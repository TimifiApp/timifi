// Every flavor has its own launcher artwork. Only the personal web build is mounted below /personal/.
module.exports = ({ config }) => {
  const personal = process.env.EXPO_PUBLIC_PERSONAL === '1'
  if (process.env.TIMIFI_WHITE_LABEL === '1') {
    if (personal || process.env.TIMIFI_PERSONAL_WEB === '1')
      throw Error('Private profile cannot be white labeled')
    const fs = require('node:fs')
    const path = require('node:path')
    const folder = path.join(__dirname, 'customer')
    const { name, color, id } = JSON.parse(fs.readFileSync(path.join(folder, 'brand.json'), 'utf8'))
    const mark = fs.readFileSync(path.join(folder, 'mark.png'))
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      !/^#[0-9a-f]{6}$/i.test(color) ||
      !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(id) ||
      mark.length > 256 * 1024 ||
      mark.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    )
      throw Error('Invalid public brand assets')
    const icon = './customer/icon.png'
    if (!fs.existsSync(path.join(folder, 'icon.png'))) throw Error('Missing customer icon')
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
        brand: { name, color, mark: 'data:image/png;base64,' + mark.toString('base64') },
      },
    }
  }
  const icon = personal ? './personal-icon.png' : './gold-icon.png'
  return {
    ...config,
    icon,
    web: { ...config.web, favicon: icon },
    name: personal ? 'تیمیفی شخصی' : 'تیمیفی طلا',
    ...(process.env.TIMIFI_PERSONAL_WEB === '1' && {
      experiments: { ...config.experiments, baseUrl: '/personal' },
    }),
  }
}
