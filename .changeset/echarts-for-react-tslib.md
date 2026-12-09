---
'@lowdefy/blocks-echarts': patch
---

fix(blocks-echarts): Production builds no longer fail to find tslib on pnpm 12

`lowdefy build` failed at the client build with `Rolldown failed to resolve import "tslib"` from `echarts-for-react` when pnpm's global virtual store was on, which pnpm 12 does by default outside CI. `echarts-for-react` 3.0.6 imports `tslib` without declaring it, and the global store gives each package only its declared dependencies. The ECharts blocks now use `echarts-for-react` 3.1.0, which declares `tslib`.
