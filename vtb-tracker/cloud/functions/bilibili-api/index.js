const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })
const https = require('https')
const crypto = require('crypto')

const MIXIN_KEY_ENC_TAB = [46,47,18,2,53,8,23,32,15,50,10,31,58,3,45,35,27,43,5,49,33,9,42,19,29,28,14,39,12,38,41,13,37,48,7,16,24,55,40,61,26,17,0,1,60,51,30,4,22,25,54,21,56,59,6,63,57,62,11,36,20,34,44,52]

var wbiCache = { imgKey: '', subKey: '', ts: 0 }

function getMixinKey(orig) {
  return MIXIN_KEY_ENC_TAB.map(n => orig[n]).join('').slice(0, 32)
}

function encWbi(params, imgKey, subKey) {
  var mixinKey = getMixinKey(imgKey + subKey)
  var wts = Math.round(Date.now() / 1000)
  params.wts = wts
  var sorted = Object.keys(params).sort()
  var query = sorted.map(function(k) { return k + '=' + params[k] }).join('&')
  var wbiSign = crypto.createHash('md5').update(query + mixinKey).digest('hex')
  params.w_rid = wbiSign
  return params
}

async function getWbiKeys(cookie) {
  var now = Date.now()
  if (wbiCache.imgKey && now - wbiCache.ts < 300000) {
    return { imgKey: wbiCache.imgKey, subKey: wbiCache.subKey }
  }
  var navRes = await biliRequest('/x/web-interface/nav', cookie)
  if (navRes.code === 0 && navRes.data && navRes.data.wbi_img) {
    wbiCache.imgKey = navRes.data.wbi_img.img_url.split('/').pop().split('.')[0]
    wbiCache.subKey = navRes.data.wbi_img.sub_url.split('/').pop().split('.')[0]
    wbiCache.ts = now
    return { imgKey: wbiCache.imgKey, subKey: wbiCache.subKey }
  }
  return null
}

function encWbi(params, imgKey, subKey) {
  const mixinKey = getMixinKey(imgKey + subKey)
  const wts = Math.round(Date.now() / 1000)
  params.wts = wts
  const sorted = Object.keys(params).sort()
  const query = sorted.map(k => `${k}=${params[k]}`).join('&')
  const wbiSign = crypto.createHash('md5').update(query + mixinKey).digest('hex')
  params.w_rid = wbiSign
  return params
}

function biliRequest(path, cookie, params = {}) {
  const qs = Object.keys(params).map(k => `${k}=${encodeURIComponent(params[k])}`).join('&')
  const url = qs ? `${path}?${qs}` : path

  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.bilibili.com',
      path: url,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://www.bilibili.com',
        'Cookie': cookie
      }
    }, (res) => {
      let body = ''
      res.on('data', chunk => body += chunk)
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body)
          resolve(parsed)
        } catch (e) { resolve({ code: -1, message: body }) }
      })
    })
    req.on('error', reject)
    req.setTimeout(15000, () => { req.destroy(); reject(new Error('timeout')) })
    req.end()
  })
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

exports.main = async (event) => {
  const { action, sessdata, dedeUserId, biliJct, mid, vmid, pn, ps, host_mid, offset, room_id, keyword, page } = event

  const cookieParts = []
  if (sessdata) cookieParts.push(`SESSDATA=${sessdata}`)
  if (dedeUserId) cookieParts.push(`DedeUserID=${dedeUserId}`)
  if (biliJct) cookieParts.push(`bili_jct=${biliJct}`)
  const cookie = cookieParts.join('; ')

  console.log('收到请求:', action, 'cookie长度:', cookie.length, 'sessdata长度:', (sessdata || '').length)

  if (action === 'testCookie') {
    const testRes = await biliRequest('/x/web-interface/nav', cookie)
    console.log('测试结果:', JSON.stringify(testRes).substring(0, 200))
    return { code: 0, data: { cookie: cookie.substring(0, 80), navCode: testRes.code, navMessage: testRes.message, mid: testRes.data ? testRes.data.mid : null } }
  }

  try {
    switch (action) {
      case 'getNav':
        return await biliRequest('/x/web-interface/nav', cookie)

      case 'getFollowings':
        return await biliRequest('/x/relation/followings', cookie, { vmid, pn: pn || 1, ps: ps || 50, order: 'desc' })

      case 'getDynamicList': {
        const wbiKeys = await getWbiKeys(cookie)
        if (!wbiKeys) return { code: -1, message: '获取WBI密钥失败' }
        const dynParams = {
          host_mid: String(host_mid),
          features: 'itemOpusStyle,listOnlyfans,opusBigCover,onlyfansVote,decorationCard,onlyfansAssetsV2,forwardListHidden,ugcDelete',
          timezone_offset: '-480'
        }
        if (offset) dynParams.offset = String(offset)
        const signedDynParams = encWbi(dynParams, wbiKeys.imgKey, wbiKeys.subKey)
        return await biliRequest('/x/polymer/web-dynamic/v1/feed/space', cookie, signedDynParams)
      }

      case 'getDynamicDetail': {
        const { dynamic_id } = event
        const wbiKeys2 = await getWbiKeys(cookie)
        if (!wbiKeys2) return { code: -1, message: '获取WBI密钥失败' }
        const detailParams = { dynamic_id, timezone_offset: '-480' }
        const signedDetailParams = encWbi(detailParams, wbiKeys2.imgKey, wbiKeys2.subKey)
        return await biliRequest('/x/polymer/web-dynamic/v1/detail', cookie, signedDetailParams)
      }

      case 'getVideoList': {
        const wbiKeys3 = await getWbiKeys(cookie)
        if (!wbiKeys3) return { code: -1, message: '获取WBI密钥失败' }
        const videoParams = { mid, pn: pn || 1, ps: ps || 20, order: 'pubdate' }
        const signedVideoParams = encWbi(videoParams, wbiKeys3.imgKey, wbiKeys3.subKey)
        return await biliRequest('/x/space/wbi/arc/search', cookie, signedVideoParams)
      }

      case 'batchLiveStatus': {
        const { mids, roomIds } = event
        if (!mids || !Array.isArray(mids)) return { code: -1, message: '缺少mids' }

        const liveMap = {}
        let pageIndex = 1
        let hasMore = true

        while (hasMore && pageIndex <= 5) {
          try {
            const liveRes = await biliRequest('/xlive/web-ucenter/v1/xfetter/FeedList', cookie, { platform: 'web', page_index: pageIndex })
            if (liveRes.code === 0 && liveRes.data && liveRes.data.list) {
              for (const live of liveRes.data.list) {
                liveMap[String(live.mid || live.uid)] = {
                  mid: live.mid || live.uid,
                  isLive: true,
                  title: live.title || '',
                  cover: live.cover || live.face || '',
                  roomId: live.room_id || 0,
                  online: live.online || 0
                }
              }
              hasMore = liveRes.data.list.length >= 20
              pageIndex++
            } else {
              hasMore = false
            }
          } catch (e) {
            hasMore = false
          }
        }

        const needCheck = []
        for (let i = 0; i < mids.length; i++) {
          if (!liveMap[String(mids[i])] && roomIds && roomIds[i] > 0) {
            needCheck.push({ mid: mids[i], roomId: roomIds[i] })
          }
        }

        for (let i = 0; i < needCheck.length; i += 5) {
          const batch = needCheck.slice(i, i + 5)
          const promises = batch.map(item =>
            biliRequest('/x/space/acc/info', cookie, { mid: item.mid })
              .then(res => {
                if (res.code === 0 && res.data && res.data.live_room) {
                  const room = res.data.live_room
                  if ((room.liveStatus || room.live_status || 0) === 1) {
                    return {
                      mid: item.mid,
                      isLive: true,
                      title: room.title || '',
                      cover: room.cover || '',
                      roomId: room.roomid || item.roomId,
                      online: room.online || 0
                    }
                  }
                }
                return null
              })
              .catch(() => null)
          )
          const batchResults = await Promise.all(promises)
          for (const r of batchResults) {
            if (r) liveMap[String(r.mid)] = r
          }
        }

        const results = []
        for (let i = 0; i < mids.length; i++) {
          const mid = String(mids[i])
          if (liveMap[mid]) {
            results.push(liveMap[mid])
          } else {
            results.push({
              mid: mids[i],
              isLive: false,
              roomId: (roomIds && roomIds[i]) || 0,
              title: '',
              cover: '',
              online: 0
            })
          }
        }
        return { code: 0, data: results }
      }

      case 'getLiveStatus': {
        const { mid: liveMid } = event
        if (liveMid) {
          const userRes = await biliRequest('/x/space/acc/info', cookie, { mid: liveMid })
          if (userRes.code === 0 && userRes.data && userRes.data.live_room) {
            const room = userRes.data.live_room
            return {
              code: 0,
              data: {
                live_status: room.liveStatus || room.live_status || 0,
                title: room.title || '',
                user_cover: room.cover || '',
                online: room.online || 0,
                room_id: room.roomid || 0
              }
            }
          }
          return userRes
        }
        return { code: -1, message: '缺少mid' }
      }

      case 'getUserInfo':
        return await biliRequest('/x/space/acc/info', cookie, { mid })

      case 'searchUser': {
        const navForSearch = await biliRequest('/x/web-interface/nav', cookie)
        if (navForSearch.code !== 0) return navForSearch
        const searchImgKey = navForSearch.data.wbi_img.img_url.split('/').pop().split('.')[0]
        const searchSubKey = navForSearch.data.wbi_img.sub_url.split('/').pop().split('.')[0]
        const searchParams = { keyword, search_type: 'bili_user', page: page || 1 }
        const signedSearch = encWbi(searchParams, searchImgKey, searchSubKey)
        return await biliRequest('/x/web-interface/wbi/search/type', cookie, signedSearch)
      }

      case 'syncFollows': {
        const navRes = await biliRequest('/x/web-interface/nav', cookie)
        if (navRes.code !== 0) return navRes
        const uid = navRes.data.mid
        let allFollows = []
        let pn2 = 1
        let hasMore = true
        while (hasMore) {
          const r = await biliRequest('/x/relation/followings', cookie, { vmid: uid, pn: pn2, ps: 50, order: 'desc' })
          if (r.code === 0 && r.data && r.data.list) {
            allFollows = allFollows.concat(r.data.list)
            hasMore = r.data.list.length === 50
            pn2++
          } else {
            hasMore = false
          }
        }
        return { code: 0, data: allFollows }
      }

      case 'syncFollowsWithFilter': {
        const navRes2 = await biliRequest('/x/web-interface/nav', cookie)
        if (navRes2.code !== 0) return navRes2
        const uid2 = navRes2.data.mid
        let allFollows2 = []
        let pn3 = 1
        let hasMore2 = true
        while (hasMore2) {
          const r2 = await biliRequest('/x/relation/followings', cookie, { vmid: uid2, pn: pn3, ps: 50, order: 'desc' })
          if (r2.code === 0 && r2.data && r2.data.list) {
            allFollows2 = allFollows2.concat(r2.data.list)
            hasMore2 = r2.data.list.length === 50
            pn3++
          } else {
            hasMore2 = false
          }
        }

        const VTB_KEYWORDS = ['虚拟', 'vtuber', 'vup', 'vtb', '虚拟主播', '虚拟歌姬', '虚拟singer', '虚拟gamer']
        const filtered = allFollows2.filter(f => {
          const sign = (f.sign || '').toLowerCase()
          const name = (f.uname || '').toLowerCase()
          return VTB_KEYWORDS.some(kw => sign.includes(kw) || name.includes(kw))
        })

        return { code: 0, data: { filtered, total: allFollows2.length, vtbCount: filtered.length } }
      }

      default:
        return { code: -1, message: '未知操作' }
    }
  } catch (err) {
    return { code: -1, message: err.message }
  }
}
