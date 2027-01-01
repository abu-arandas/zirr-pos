// electron-builder configuration.
//
// This lives here rather than under `build` in package.json because the Windows
// signing block has to be conditional: `signtoolOptions` and `azureSignOptions`
// are mutually exclusive, and `publisherName` must be absent entirely on an
// unsigned build (see electron/windowsSigning.cjs for why). Static JSON cannot
// express that.

const { resolveWindowsSigning } = require('./electron/windowsSigning.cjs');

const signing = resolveWindowsSigning(process.env);

// One line in the build log saying which path was taken, so an unsigned build
// is never mistaken for a signed one when reading CI output.
const description = {
  azure: 'Azure Trusted Signing',
  signtool: '.pfx certificate via signtool',
  none: 'UNSIGNED — Windows will warn on download and on first run',
}[signing.mode];
console.log(`[electron-builder] Windows code signing: ${description}`);

module.exports = {
  // The app id predates the Zirr name and must not change: Windows finds the
  // existing install (and its uninstaller) by it, so an update replaces the
  // old EA POS install in place instead of installing a second copy.
  appId: 'com.eapos.app',
  productName: 'Zirr POS',
  copyright: 'Copyright © 2026 Arandas Tech (Ehab Arandas)',
  artifactName: 'Zirr-POS-Setup-${version}.${ext}',
  directories: {
    output: 'release',
    buildResources: 'buildResources',
  },
  publish: [
    {
      provider: 'github',
      owner: 'abu-arandas',
      repo: 'zirr-pos',
    },
  ],
  win: {
    target: ['nsis'],
    requestedExecutionLevel: 'asInvoker',
    verifyUpdateCodeSignature: true,
    icon: 'buildResources/icon.ico',
    ...signing.winOverrides,
  },
  // Installed for the Windows user who runs the till, not for the whole computer. Windows asks for
  // an administrator at every change to Program Files, so a till there could never update itself.
  // buildResources/installer.nsh takes away the copy an older version left in Program Files.
  nsis: {
    oneClick: true,
    perMachine: false,
    packElevateHelper: false,
    include: 'buildResources/installer.nsh',
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    runAfterFinish: true,
    shortcutName: 'Zirr POS',
  },
  // Test files sit beside the modules they cover, so they have to be excluded
  // explicitly or `electron/**/*` ships them inside the installer.
  files: ['dist/**/*', 'electron/**/*'],
};
