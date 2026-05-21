# web

React + TypeScript + Vite frontend for `bae-test-gen`.

See the project root [README](../README.md) for setup, configuration, and architecture.

## Scripts

```bash
npm run dev       # vite dev server on :3000
npm run build     # tsc -b && vite build
npm run preview   # serve dist/
npm run lint      # eslint
```

## Layout

```
src/
├── App.tsx                  main UI
├── main.tsx                 React entrypoint
├── components/              error boundary + shadcn primitives
├── hooks/use-generate.ts    streaming generation state
├── lib/
│   ├── llm.ts               LLM client + JSON recovery parser
│   ├── jira.ts              Jira config, payload mapping, ECR search
│   ├── ecr-loader.ts        loads prompts and local ECRs from the dev proxy
│   └── utils.ts             tailwind class merger
└── types/test-case.ts
```

The dev-server middleware lives in `vite.config.ts` and handles the LLM and Jira proxy routes.
