# Synapse Memory (`synapse-memory`)

AI-Native 0-Token 인과율 메모리 엔진 2.0 (`memory`) + Markdown-First 커넥톰·Causal-WAL 시계열 데이터베이스 (`db`) 통합 패키지입니다.

## 주요 기능
- **Causal Memory 2.0**: SQLite WAL 원자적 트랜잭션, MCP 서버, 타임트래블, SNN-RAG
- **Synapse-DB (`./db`)**: 12종 대중 문서(PDF/DOCX/PPTX/XLSX/HWPX/HWP5/MD/JSON 등) DCI 파싱·편집, Zero-GC 링버퍼 WAL, Obsidian Canvas 내보내기

## 실행 및 테스트
```bash
bun install
bun test
```
