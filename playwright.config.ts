import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
 testDir:'./tests', testMatch:['communication.spec.ts','phrases.spec.ts','frozen-panel.spec.ts','account-ui.spec.ts','recovery.spec.ts'], fullyParallel:false, workers:1,
 timeout:45000, expect:{timeout:8000}, reporter:[['list'],['json',{outputFile:'.local/test-results/browser.json'}]],
 use:{baseURL:process.env.AAC_TEST_URL??'http://localhost:8089',trace:'retain-on-failure',screenshot:'only-on-failure'},
 projects:[{name:'desktop-chromium',use:{...devices['Desktop Chrome'],viewport:{width:1440,height:960}}},{name:'tablet-chromium',use:{...devices['iPad Pro 11'],defaultBrowserType:'chromium'}}],
 outputDir:'.local/test-results/browser',
});
