const storage = require('./storage')

class BiliBiliAPI {
  constructor() {
    this.lastRequestTime = {}
    this.MIN_INTERVAL = 600
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  async throttle(key) {
    const now = Date.now()
    const elapsed = now - (this.lastRequestTime[key] || 0)
    if (elapsed < this.MIN_INTERVAL) {
      await this.sleep(this.MIN_INTERVAL - elapsed)
    }
    this.lastRequestTime[key] = Date.now()
  }

  getCredentials() {
    const userInfo = storage.getUserInfo()
    return {
      sessdata: userInfo ? userInfo.sessdata : '',
      dedeUserId: userInfo ? userInfo.dedeUserId || '' : '',
      biliJct: userInfo ? userInfo.biliJct || '' : ''
    }
  }

  async call(action, params = {}) {
    const creds = this.getCredentials()
    await this.throttle(action)

    for (let retry = 0; retry < 3; retry++) {
      const res = await wx.cloud.callFunction({
        name: 'bilibili-api',
        data: { action, ...creds, ...params }
      })

      const result = res.result
      if (result && result.code === 0) return result.data
      
      if (result && (result.code === -799 || result.code === -403)) {
        await this.sleep(2000 * (retry + 1))
        continue
      }

      throw { code: result ? result.code : -1, message: result ? result.message : '请求失败' }
    }
    throw { code: -799, message: '请求过于频繁' }
  }

  async getNavInfo(sessdata) {
    const creds = this.getCredentials()
    const token = sessdata || creds.sessdata
    const res = await wx.cloud.callFunction({
      name: 'bilibili-api',
      data: { action: 'getNav', sessdata: token, dedeUserId: creds.dedeUserId, biliJct: creds.biliJct }
    })
    if (res.result && res.result.code === 0) return res.result.data
    throw { code: res.result ? res.result.code : -1, message: '获取用户信息失败' }
  }

  async getUserInfo(mid) {
    return this.call('getUserInfo', { mid })
  }

  async getFollowings(vmid, pn = 1, ps = 50) {
    return this.call('getFollowings', { vmid, pn, ps })
  }

  async getDynamicList(host_mid, offset = '') {
    const params = { host_mid }
    if (offset) params.offset = offset
    return this.call('getDynamicList', params)
  }

  async getDynamicDetail(dynamic_id) {
    return this.call('getDynamicDetail', { dynamic_id })
  }

  async getVideoList(mid, pn = 1, ps = 20) {
    return this.call('getVideoList', { mid, pn, ps })
  }

  async getLiveStatus(room_id, mid) {
    return this.call('getLiveStatus', { room_id, mid })
  }

  async batchLiveStatus(mids, roomIds) {
    return this.call('batchLiveStatus', { mids, roomIds })
  }

  async searchUser(keyword, page = 1) {
    return this.call('searchUser', { keyword, page })
  }

  async syncFollows() {
    return this.call('syncFollows')
  }




}

const biliAPI = new BiliBiliAPI()
module.exports = biliAPI
