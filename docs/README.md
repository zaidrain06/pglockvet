# pglockvet Web Playground & Lock Queue Simulator

Interactive browser playground and PostgreSQL lock-queue amplification simulator for `pglockvet`, powered directly by the Go analyzer compiled to WebAssembly (`cmd/pglockvet-wasm` -> `pglockvet.wasm`).

## Local Development

```bash
# 1. From repository root: compile the Go analyzer to WebAssembly
mkdir -p web/public
GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/pglockvet.wasm ./cmd/pglockvet-wasm
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" web/public/wasm_exec.js 2>/dev/null || \
  cp "$(go env GOROOT)/misc/wasm/wasm_exec.js" web/public/wasm_exec.js

# 2. Start Vite dev server
cd web
npm install
npm run dev
```
