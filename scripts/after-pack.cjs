const path = require('node:path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = path.resolve('build/icon.ico');
  const version = context.packager.appInfo.version || '1.0.0';

  const { rcedit } = await import('rcedit');
  await rcedit(exePath, {
    icon: iconPath,
    'file-version': version,
    'product-version': version,
    'version-string': {
      ProductName: 'NEONDECK',
      FileDescription: 'NEONDECK — Synthwave Audio Player',
      CompanyName: 'NEONDECK Studio',
      OriginalFilename: 'NEONDECK.exe',
      InternalName: 'NEONDECK',
    },
  });

  console.log(`Stamped icon and metadata onto ${exePath}`);
};
