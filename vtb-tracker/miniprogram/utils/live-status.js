var storage = require('./storage')

var CACHE_KEY = 'liveStatusCache'
var CACHE_DURATION = 120000

function getLocalCache() {
  try {
    var cache = wx.getStorageSync(CACHE_KEY)
    if (cache && Date.now() - cache.timestamp < CACHE_DURATION) {
      return cache.data
    }
  } catch (e) {}
  return null
}

function setLocalCache(data) {
  try {
    wx.setStorageSync(CACHE_KEY, { data: data, timestamp: Date.now() })
  } catch (e) {}
}

function clearCache() {
  try {
    wx.removeStorageSync(CACHE_KEY)
  } catch (e) {}
}

async function loadAllStatus(force) {
  if (!force) {
    var localCached = getLocalCache()
    if (localCached) return localCached
  }

  var followList = storage.getFollowList()
  if (!followList || followList.length === 0) return []

  try {
    var mids = followList.map(function(v) { return v.biliUid })
    var res = await wx.cloud.callFunction({
      name: 'get-live-cache',
      data: { mids: mids }
    })

    if (res.result && res.result.success && res.result.data) {
      var cacheMap = {}
      for (var i = 0; i < res.result.data.length; i++) {
        cacheMap[String(res.result.data[i].biliUid)] = res.result.data[i]
      }

      var updatedList = []
      for (var j = 0; j < followList.length; j++) {
        var vtb = {}
        for (var key in followList[j]) { vtb[key] = followList[j][key] }
        var cached = cacheMap[String(vtb.biliUid)]
        if (cached) {
          vtb.isLive = cached.isLive
          vtb.title = cached.title || vtb.title || ''
          vtb.cover = cached.cover || vtb.cover || ''
          vtb.roomId = cached.roomId || vtb.roomId || 0
          vtb.online = cached.online || 0
        }
        updatedList.push(vtb)
      }

      storage.setFollowList(updatedList)
      setLocalCache(updatedList)
      return updatedList
    }
  } catch (e) {
    console.warn('获取直播缓存失败:', e)
  }

  return followList
}

function getLiveVtbs(list) {
  var result = []
  for (var i = 0; i < list.length; i++) {
    if (list[i].isLive) result.push(list[i])
  }
  return result
}

module.exports = {
  loadAllStatus: loadAllStatus,
  getLiveVtbs: getLiveVtbs,
  clearCache: clearCache
}
