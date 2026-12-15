// electron-builder "beforePack" hook. npm only installs ffmpeg for the machine doing the build,
// so fetch the binary of each packaged platform into vendor/ffmpeg/<os>-<arch>.
const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { Arch } = require('electron-builder');

module.exports = async function fetchFfmpeg({ electronPlatformName: platform, arch, packager }) {
  const archName = Arch[arch];
  // win, linux or mac: the same name as ${os} in electron-builder.yml.
  const os = packager.platform.buildConfigurationKey;
  const folder = path.join(__dirname, '..', 'vendor', 'ffmpeg', `${os}-${archName}`);
  const binary = path.join(folder, platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  // The license is downloaded last, so its presence means the download finished.
  if (existsSync(`${binary}.LICENSE`)) return;

  mkdirSync(folder, { recursive: true });
  execFileSync(process.execPath, [require.resolve('ffmpeg-static/install.js')], {
    stdio: 'inherit',
    env: {
      ...process.env,
      FFMPEG_BIN: binary,
      npm_config_platform: platform,
      npm_config_arch: archName,
    },
  });
};
