// Personal web assets keep the /personal/ prefix on both the dedicated host and staging.
module.exports = ({ config }) => {
  const personal = process.env.EXPO_PUBLIC_PERSONAL === '1'
  if (process.env.TIMIFI_WHITE_LABEL === '1') {
    if (personal || process.env.TIMIFI_PERSONAL_WEB === '1')
      throw Error('Private profile cannot be white labeled')
    const fs = require('node:fs')
    const path = require('node:path')
    const folder = path.join(__dirname, 'customer')
    // Colors, texts, tools and rules come from this server after sign-in.
    const { name, id, server, color } = JSON.parse(
      fs.readFileSync(path.join(folder, 'brand.json'), 'utf8'),
    )
    const icon = './customer/icon.png'
    if (!fs.existsSync(path.join(folder, 'icon.png'))) throw Error('Missing customer icon')
    const small = path.join(folder, 'mark.png')
    const mark = fs.readFileSync(fs.existsSync(small) ? small : path.join(folder, 'icon.png'))
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      (color !== undefined && !/^#[0-9a-f]{6}$/i.test(color)) ||
      !/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[\w./-]*)?$/i.test(server) ||
      !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(id) ||
      mark.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    )
      throw Error('Invalid public brand assets')
    if (mark.length > 256 * 1024) throw Error('Add a mark.png smaller than 256 KB')
    return {
      ...config,
      name,
      icon,
      scheme: id.replaceAll('.', '-'),
      ios: { ...config.ios, bundleIdentifier: id },
      android: { ...config.android, package: id },
      web: { ...config.web, favicon: icon },
      extra: {
        ...config.extra,
        brand: { name, color, server, mark: 'data:image/png;base64,' + mark.toString('base64') },
      },
    }
  }
  // The phone's assistant role is offered by the personal app only.
  const site = personal && process.env.TIMIFI_ANDROID_SITE === '1'
  const release = require('./android-release.json')
  const assist = personal && {
    version: release.version,
    ios: { ...config.ios, buildNumber: String(release.versionCode) },
    ...(site && {
      android: { ...config.android, versionCode: release.versionCode },
    }),
    plugins: [...(config.plugins || []), './assistant.plugin.js'],
    extra: { ...config.extra, assist: true, siteRelease: site ? release : null },
  }
  const icon = personal ? './personal-icon.png' : './icon.png'
  return {
    ...config,
    ...assist,
    icon,
    // The launcher has an opaque background. Browser tabs need the transparent brand mark.
    web: { ...config.web, favicon: personal ? './public/personal-tab.png' : icon },
    name: 'تیمیفی',
    ...(process.env.TIMIFI_PERSONAL_WEB === '1' && {
      experiments: { ...config.experiments, baseUrl: '/personal' },
    }),
  }
}
