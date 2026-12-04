import {requestJson} from './Request.js'

// Fork mrgnsrl: Telmi Sync and Telmi OS are updated from the forks, not from the original repositories
// (an official Telmi OS would remove the Wi-Fi features).
const
  TELMIOS_REPOSITORY = 'mrgnsrl/Telmi-story-teller',
  TELMISYNC_REPOSITORY = 'mrgnsrl/Telmi-Sync',
  TELMIOS_RELEASES_URL = 'https://api.github.com/repos/' + TELMIOS_REPOSITORY + '/releases',
  TELMISYNC_RELEASES_URL = 'https://api.github.com/repos/' + TELMISYNC_REPOSITORY + '/releases',
  TELMISYNC_DOWNLOAD_PAGE = 'https://github.com/' + TELMISYNC_REPOSITORY + '/releases/latest',

  // Latest Telmi OS update: {version, url} or null.
  getLatestTelmiOSUpdate = async () => {
    const json = await requestJson(TELMIOS_RELEASES_URL, {})
    if (!Array.isArray(json) || !json.length) {
      return null
    }
    const
      release = json[0],
      asset = (release.assets || []).find((a) => a.name === 'TelmiOS_v' + release.tag_name + '-update.zip')
    return asset === undefined ? null : {version: release.tag_name, url: asset.browser_download_url}
  }

export {TELMIOS_RELEASES_URL, TELMISYNC_RELEASES_URL, TELMISYNC_DOWNLOAD_PAGE, getLatestTelmiOSUpdate}
