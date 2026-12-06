import {defineConfig,devices} from '@playwright/test';
const deployed=process.env.TEST_SITE_URL;
export default defineConfig({
  testDir:'./tests/browser',timeout:45_000,workers:process.env.CI?2:3,reporter:'list',
  use:{baseURL:deployed||'http://127.0.0.1:4174/',channel:process.env.BROWSER_CHANNEL||undefined,trace:'retain-on-failure'},
  projects:[{name:'desktop',use:devices['Desktop Chrome']},{name:'mobile',use:devices['Pixel 7']}],
  webServer:deployed?undefined:[
   {command:'npm run dev:local',url:'http://127.0.0.1:8761/api/health',env:{OPS_TEST_MEMORY:'1'},reuseExistingServer:false},
   {command:'npm run dev -- --port 4174 --strictPort',url:'http://127.0.0.1:4174/',env:{VITE_LOCAL_API:'true'},reuseExistingServer:false},
  ],
});
