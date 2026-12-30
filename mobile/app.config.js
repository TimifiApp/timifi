// Mount the private test client below /personal/ without changing other builds.
module.exports = ({ config }) => {
  if (process.env.TIMIFI_PERSONAL_WEB !== '1') return config
  return {
    ...config,
    name: 'تیمیفی شخصی',
    experiments: { ...config.experiments, baseUrl: '/personal' },
  }
}
