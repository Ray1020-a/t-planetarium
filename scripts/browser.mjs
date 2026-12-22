import { chromium } from 'playwright';

// Headless browser for all scripts. Renders on the graphics card (Direct3D 11), which is
// many times faster than software WebGL and leaves memory free for parallel pages.
// Set SOFTWARE_GL=1 on a computer without a usable GPU.
const software = process.env.SOFTWARE_GL || process.platform !== 'win32';
export const launch = (args = []) =>
  chromium.launch({ args: [...(software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']), ...args] });
