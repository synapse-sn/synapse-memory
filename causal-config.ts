import { homedir } from 'node:os';
import { resolve } from 'node:path';

/**
 * 인과율 메모리(Causal Memory) 전역 설정 및 환경 변수 모듈
 * 하드코딩을 배제하고 환경 변수와 OS 표준 경로를 통해 설정값을 관리합니다.
 */
export const CAUSAL_MEMORY_CONFIG = {
  /** 데이터베이스 스키마 버전 */
  SCHEMA_VERSION: process.env.SYNAPSE_MEMORY_VERSION || '2.1.0',

  /** 전역 인과율 메모리 데이터베이스 기본 경로 */
  GLOBAL_DB_PATH:
    process.env.SYNAPSE_MEMORY_PATH ||
    resolve(homedir(), '.gemini', 'antigravity', 'causal_memory.json'),

  /** 구형 메모리 백업 경로 */
  LEGACY_BACKUP_PATH:
    process.env.SYNAPSE_MEMORY_BACKUP_PATH ||
    resolve(homedir(), '.gemini', 'antigravity', 'memory_backup_20261101.json'),

  /** 패키지 내장 폴백 데이터베이스 경로 */
  LOCAL_DB_PATH: resolve(import.meta.dir, 'causal-memory.json'),

  /** 독립 로컬 데몬 서버 기본 호스트 */
  DEFAULT_HOST: process.env.SYNAPSE_MEMORY_HOST || '127.0.0.1',

  /** 독립 로컬 데몬 서버 기본 포트 */
  DEFAULT_PORT: parseInt(process.env.SYNAPSE_MEMORY_PORT || '4242', 10),

  /** 원격 Causal Memory 데몬 프록시 URL (예: Tailscale 피어 http://100.82.92.122:4242) */
  REMOTE_URL: process.env.SYNAPSE_MEMORY_REMOTE_URL || '',

  /** 원격 요청 제한 시간 (ms) */
  REMOTE_TIMEOUT_MS: parseInt(process.env.SYNAPSE_MEMORY_REMOTE_TIMEOUT || '3000', 10),

  /** MCP 서버 프로토콜 버전 */
  MCP_PROTOCOL_VERSION: process.env.SYNAPSE_MCP_VERSION || '2024-11-05',

  /** MCP 서버 식별 이름 */
  MCP_SERVER_NAME: 'synapse-causal-memory',

  /** 공명 쿼리 시 컨텍스트 최대 노출 줄 수 (토큰 절감 임계치) */
  MAX_CONTEXT_PREVIEW_LINES: parseInt(process.env.SYNAPSE_MEMORY_MAX_PREVIEW || '5', 10),

  /** 전역 컨텍스트 스냅샷(Checkpoint) 저장소 기본 경로 */
  CONTEXT_DB_PATH:
    process.env.SYNAPSE_CONTEXT_PATH ||
    resolve(homedir(), '.gemini', 'antigravity', 'causal_contexts.json'),

  /** 패키지 내장 폴백 컨텍스트 스냅샷 경로 */
  LOCAL_CONTEXT_DB_PATH: resolve(import.meta.dir, 'causal-contexts.json'),

  /** 최대 보존 컨텍스트 체크포인트 개수 */
  MAX_CHECKPOINTS_RETAINED: parseInt(process.env.SYNAPSE_MAX_CHECKPOINTS || '50', 10),

  /** 모델 컨텍스트 윈도우 총 토큰 수 (기본 100만) */
  CONTEXT_WINDOW_TOKENS: parseInt(process.env.SYNAPSE_CONTEXT_WINDOW_TOKENS || '1000000', 10),

  /** 컨텍스트 압축 트리거 간격 토큰 수 (기본 10만 단위) */
  COMPACTION_STEP_TOKENS: parseInt(process.env.SYNAPSE_COMPACTION_STEP_TOKENS || '100000', 10),

  /** 단위 간격과 별개로 추가 압축을 트리거할 사용률 지점(%) 목록 (쉼표 구분, 기본 40%) */
  COMPACTION_PERCENT_MARKERS: process.env.SYNAPSE_COMPACTION_PERCENT_MARKERS || '40',

  /** 컨텍스트 압축 진행 상태 저장소 경로 */
  COMPACTION_DB_PATH:
    process.env.SYNAPSE_COMPACTION_PATH ||
    resolve(homedir(), '.gemini', 'antigravity', 'causal_compaction.json'),

  /** 압축 이력 최대 보존 개수 (세션당) */
  COMPACTION_HISTORY_LIMIT: parseInt(process.env.SYNAPSE_COMPACTION_HISTORY_LIMIT || '20', 10),

  /** 옵시디언(Obsidian) 볼트 기본 연동 루트 경로 */
  DEFAULT_OBSIDIAN_VAULT_PATH:
    process.env.SYNAPSE_OBSIDIAN_VAULT ||
    resolve(homedir(), 'Documents', 'Min', 'Min'),

  /** 옵시디언 볼트 내부 인과율 렌즈 저장 서브디렉터리 */
  OBSIDIAN_LENS_SUBDIR: process.env.SYNAPSE_LENS_SUBDIR || 'Synapse-Mental',

  /** HTTP JSON 요청 본문 최대 허용 크기 (바이트, 기본 2MB) */
  MAX_HTTP_BODY_BYTES: parseInt(
    process.env.SYNAPSE_MAX_HTTP_BODY_BYTES || String(2 * 1024 * 1024),
    10
  ),

  /** 로컬/원격 데몬 인증 토큰 (설정 시 Authorization Bearer 또는 X-Synapse-Token 검증) */
  AUTH_TOKEN: process.env.SYNAPSE_MEMORY_TOKEN || '',

  /** HTTP CORS 허용 Origin 기본값 (와일드카드 * 차단) */
  CORS_ALLOW_ORIGIN: process.env.SYNAPSE_CORS_ORIGIN || 'http://127.0.0.1',
} as const;
