const KEYS = {
  USER_INFO: 'userInfo',
  FOLLOW_LIST: 'followList',
  SETTINGS: 'notificationSettings',
  LAST_SYNC: 'lastSyncTime'
}

function get(key) {
  try {
    return wx.getStorageSync(key)
  } catch (e) {
    console.error('读取缓存失败:', key, e)
    return null
  }
}

function set(key, value) {
  try {
    wx.setStorageSync(key, value)
    return true
  } catch (e) {
    console.error('写入缓存失败:', key, e)
    return false
  }
}

function remove(key) {
  try {
    wx.removeStorageSync(key)
    return true
  } catch (e) {
    console.error('删除缓存失败:', key, e)
    return false
  }
}

function getUserInfo() {
  return get(KEYS.USER_INFO)
}

function setUserInfo(info) {
  return set(KEYS.USER_INFO, info)
}

function getFollowList() {
  return get(KEYS.FOLLOW_LIST) || []
}

function setFollowList(list) {
  return set(KEYS.FOLLOW_LIST, list)
}

function addFollow(vtb) {
  const list = getFollowList()
  const exists = list.find(item => item.biliUid === vtb.biliUid)
  if (!exists) {
    list.push(vtb)
    setFollowList(list)
    clearLiveCache()
    notifyChanged()
    return true
  }
  return false
}

async function addFollowWithInfo(vtb) {
  const biliAPI = require('./bilibili-api')
  const list = getFollowList()
  const exists = list.find(item => item.biliUid === vtb.biliUid)
  if (exists) return false

  var roomId = vtb.roomId || 0
  if (!roomId || roomId <= 0) {
    try {
      const info = await biliAPI.getUserInfo(vtb.biliUid)
      if (info && info.live_room) {
        roomId = info.live_room.roomid || 0
      }
    } catch (e) {}
  }

  vtb.roomId = roomId
  list.push(vtb)
  setFollowList(list)
  clearLiveCache()
  notifyChanged()
  return true
}

function removeFollow(biliUid) {
  let list = getFollowList()
  list = list.filter(item => item.biliUid !== biliUid)
  setFollowList(list)
  clearLiveCache()
  notifyChanged()
}

function clearLiveCache() {
  try {
    wx.removeStorageSync('liveStatusCache')
  } catch (e) {}
}

function notifyChanged() {
  try {
    var app = getApp()
    if (app && app.notifyChanged) {
      app.notifyChanged()
    }
  } catch (e) {}
}

function getSettings() {
  return get(KEYS.SETTINGS) || {
    dynamicNotify: true,
    videoNotify: true,
    liveNotify: true,
    quietStart: '23:00',
    quietEnd: '08:00'
  }
}

function setSettings(settings) {
  return set(KEYS.SETTINGS, settings)
}

function getLastSyncTime() {
  return get(KEYS.LAST_SYNC) || 0
}

function setLastSyncTime(time) {
  return set(KEYS.LAST_SYNC, time)
}

module.exports = {
  KEYS,
  get,
  set,
  remove,
  getUserInfo,
  setUserInfo,
  getFollowList,
  setFollowList,
  addFollow,
  addFollowWithInfo,
  removeFollow,
  clearLiveCache,
  getSettings,
  setSettings,
  getLastSyncTime,
  setLastSyncTime
}
