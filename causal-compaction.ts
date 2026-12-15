import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CAUSAL_MEMORY_CONFIG } from './causal-config';

/**
 * 컨텍스트 압축 정책 규격 (토큰 단위 경계 계산 입력)
 */
export interface CompactionPolicy {
  readonly windowTokens: number;
  readonly stepTokens: number;
  readonly percentMarkers: readonly number[];
}

/**
 * 세션별 압축 이력 단일 레코드
 */
export interface CompactionRecord {
  readonly boundaryTokens: number;
  readonly usedTokens: number;
  readonly checkpointId?: string;
  readonly recordedAt: string;
}

interface SessionCompactionState {
  lastBoundaryTokens: number;
  lastUsedTokens: number;
  updatedAt: string;
  history: CompactionRecord[];
}

interface CompactionDatabase {
  readonly version: string;
  sessions: Record<string, SessionCompactionState>;
}

/**
 * 토큰 사용량 평가 결과
 */
export interface CompactionEvaluation {
  readonly sessionId: string;
  readonly usedTokens: number;
  readonly windowTokens: number;
  readonly usagePercent: number;
  readonly shouldCompact: boolean;
  readonly crossedBoundaryTokens: number | null;
  readonly lastBoundaryTokens: number;
  readonly nextBoundaryTokens: number | null;
  readonly reason: string;
}

/**
 * 쉼표 구분 퍼센트 문자열을 안전하게 숫자 배열로 변환 (0 초과 100 이하만 허용)
 */
export function parsePercentMarkers(raw: string): number[] {
  return raw
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value) && value > 0 && value <= 100);
}

/**
 * 환경 설정에서 기본 압축 정책 생성
 */
export function defaultCompactionPolicy(): CompactionPolicy {
  return {
    windowTokens: CAUSAL_MEMORY_CONFIG.CONTEXT_WINDOW_TOKENS,
    stepTokens: CAUSAL_MEMORY_CONFIG.COMPACTION_STEP_TOKENS,
    percentMarkers: parsePercentMarkers(CAUSAL_MEMORY_CONFIG.COMPACTION_PERCENT_MARKERS),
  };
}

/**
 * 정책으로부터 오름차순 압축 경계(토큰) 목록 계산
 * - 단위 간격(stepTokens)의 모든 배수 + 퍼센트 지점(windowTokens 기준) 합집합
 */
export function computeBoundaries(policy: CompactionPolicy): number[] {
  if (!Number.isFinite(policy.windowTokens) || policy.windowTokens <= 0) {
    throw new Error('컨텍스트 윈도우 토큰 수는 0보다 커야 합니다.');
  }
  const set = new Set<number>();
  if (Number.isFinite(policy.stepTokens) && policy.stepTokens > 0) {
    for (let t = policy.stepTokens; t <= policy.windowTokens; t += policy.stepTokens) {
      set.add(t);
    }
  }
  for (const percent of policy.percentMarkers) {
    set.add(Math.round((policy.windowTokens * percent) / 100));
  }
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * 토큰 사용량 기반 컨텍스트 압축 시점 추적기 (SRP: 경계 판정과 진행 상태 영속화만 담당)
 */
export class ContextCompactionTracker {
  private readonly dbPath: string;
  private readonly policy: CompactionPolicy;
  private readonly boundaries: number[];
  private database: CompactionDatabase;

  constructor(customPath?: string, policy?: CompactionPolicy) {
    this.dbPath = customPath || CAUSAL_MEMORY_CONFIG.COMPACTION_DB_PATH;
    this.policy = policy || defaultCompactionPolicy();
    this.boundaries = computeBoundaries(this.policy);
    this.database = this.loadDatabase();
  }

  private loadDatabase(): CompactionDatabase {
    try {
      if (existsSync(this.dbPath)) {
        const parsed = JSON.parse(readFileSync(this.dbPath, 'utf-8')) as CompactionDatabase;
        if (parsed && typeof parsed.sessions === 'object' && parsed.sessions !== null) {
          return parsed;
        }
      }
    } catch {
      // 파일 손상 시 빈 상태로 안전 복구
    }
    return { version: CAUSAL_MEMORY_CONFIG.SCHEMA_VERSION, sessions: {} };
  }

  private saveDatabase(): void {
    mkdirSync(dirname(this.dbPath), { recursive: true });
    const tmpPath = `${this.dbPath}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(this.database, null, 2), 'utf-8');
    renameSync(tmpPath, this.dbPath);
  }

  private static normalizeSession(sessionId?: string): string {
    return (sessionId || 'default-session').trim() || 'default-session';
  }

  /** 사용량 이하의 가장 큰 경계 (없으면 0) */
  private highestBoundaryAtOrBelow(usedTokens: number): number {
    let found = 0;
    for (const b of this.boundaries) {
      if (b <= usedTokens) found = b;
      else break;
    }
    return found;
  }

  /** 마지막 압축 경계 초과의 다음 경계 (없으면 null) */
  private nextBoundaryAbove(tokens: number): number | null {
    for (const b of this.boundaries) {
      if (b > tokens) return b;
    }
    return null;
  }

  /**
   * 현재 토큰 사용량을 평가하여 압축 필요 여부를 판정
   * - 압축 기록(recordCompaction)은 변경하지 않지만, 사용량이 마지막 압축 경계보다 줄어든 경우
   *   (압축이 실제 수행된 것)에는 경계를 현재 사용량 기준으로 재무장(re-arm)하여 영속화
   */
  public evaluate(sessionId: string | undefined, usedTokens: number): CompactionEvaluation {
    if (!Number.isFinite(usedTokens) || usedTokens < 0) {
      throw new Error('사용 토큰 수(usedTokens)는 0 이상의 숫자여야 합니다.');
    }
    const session = ContextCompactionTracker.normalizeSession(sessionId);
    const state = this.database.sessions[session];
    let lastBoundary = state?.lastBoundaryTokens ?? 0;
    if (state && usedTokens < lastBoundary) {
      lastBoundary = this.highestBoundaryAtOrBelow(usedTokens);
      this.database.sessions[session] = {
        ...state,
        lastBoundaryTokens: lastBoundary,
        lastUsedTokens: usedTokens,
        updatedAt: new Date().toISOString(),
      };
      this.saveDatabase();
    }

    const crossed = this.highestBoundaryAtOrBelow(usedTokens);
    const shouldCompact = crossed > lastBoundary;
    const usagePercent = Number(((usedTokens / this.policy.windowTokens) * 100).toFixed(2));
    const nextBoundary = this.nextBoundaryAbove(shouldCompact ? crossed : lastBoundary);

    return {
      sessionId: session,
      usedTokens,
      windowTokens: this.policy.windowTokens,
      usagePercent,
      shouldCompact,
      crossedBoundaryTokens: shouldCompact ? crossed : null,
      lastBoundaryTokens: lastBoundary,
      nextBoundaryTokens: nextBoundary,
      reason: shouldCompact
        ? `${crossed.toLocaleString('ko-KR')} 토큰 경계 도달(사용률 ${usagePercent}%): 컨텍스트 압축 필요`
        : `압축 불필요(사용률 ${usagePercent}%)`,
    };
  }

  /**
   * 압축 수행 완료를 기록하여 해당 경계 이하 재트리거를 방지
   */
  public recordCompaction(
    sessionId: string | undefined,
    usedTokens: number,
    boundaryTokens: number,
    checkpointId?: string
  ): CompactionRecord {
    const session = ContextCompactionTracker.normalizeSession(sessionId);
    const nowIso = new Date().toISOString();
    const record: CompactionRecord = {
      boundaryTokens,
      usedTokens,
      checkpointId,
      recordedAt: nowIso,
    };
    const prev = this.database.sessions[session];
    const history = [record, ...(prev?.history ?? [])].slice(
      0,
      Math.max(1, CAUSAL_MEMORY_CONFIG.COMPACTION_HISTORY_LIMIT)
    );
    this.database.sessions[session] = {
      lastBoundaryTokens: boundaryTokens,
      lastUsedTokens: usedTokens,
      updatedAt: nowIso,
      history,
    };
    this.saveDatabase();
    return record;
  }

  /** 현재 적용 중인 압축 경계 목록 */
  public getBoundaries(): readonly number[] {
    return this.boundaries;
  }

  /** 세션 압축 이력 조회 */
  public getHistory(sessionId?: string): readonly CompactionRecord[] {
    return this.database.sessions[ContextCompactionTracker.normalizeSession(sessionId)]?.history ?? [];
  }
}
