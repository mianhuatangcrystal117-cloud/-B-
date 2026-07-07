const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })
const db = cloud.database()
const https = require('https')

function biliRequest(path, cookie, params) {
  const qs = Object.keys(params || {}).map(k => `${k}=${encodeURIComponent(params[k])}`).join('&')
  const url = qs ? `${path}?${qs}` : path

  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.bilibili.com',
      path: url,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://www.bilibili.com',
        'Cookie': cookie || ''
      }
    }, (res) => {
      let body = ''
      res.on('data', chunk => body += chunk)
      res.on('end', () => {
        try { resolve(JSON.parse(body)) } catch (e) { resolve({ code: -1 }) }
      })
    })
    req.on('error', reject)
    req.setTimeout(15000, () => { req.destroy(); reject(new Error('timeout')) })
    req.end()
  })
}

exports.main = async (event) => {
  try {
    const usersRes = await db.collection('users').limit(100).get()
    const users = usersRes.data

    const allVtbs = []
    for (const user of users) {
      const vtbsRes = await db.collection('user_vtbs').where({ openId: user.openId }).get()
      for (const uv of vtbsRes.data) {
        if (!allVtbs.find(v => v.biliUid === uv.vtbBiliUid)) {
          const vtbRes = await db.collection('vtbs').where({ biliUid: uv.vtbBiliUid }).get()
          if (vtbRes.data.length > 0) {
            allVtbs.push(vtbRes.data[0])
          }
        }
      }
    }

    if (allVtbs.length === 0) {
      return { success: true, message: '没有VTB需要检查' }
    }

    const mids = allVtbs.map(v => v.biliUid)
    const liveMap = {}

    for (let page = 1; page <= 5; page++) {
      try {
        const feedRes = await biliRequest('/xlive/web-ucenter/v1/xfetter/FeedList', '', { platform: 'web', page_index: page })
        if (feedRes.code === 0 && feedRes.data && feedRes.data.list) {
          for (const live of feedRes.data.list) {
            liveMap[String(live.mid || live.uid)] = {
              mid: live.mid || live.uid,
              isLive: true,
              title: live.title || '',
              cover: live.cover || live.face || '',
              roomId: live.room_id || 0,
              online: live.online || 0
            }
          }
          if (feedRes.data.list.length < 20) break
        } else {
          break
        }
      } catch (e) {
        break
      }
    }

    const cacheData = []
    const now = new Date()

    for (const vtb of allVtbs) {
      const liveInfo = liveMap[String(vtb.biliUid)]
      cacheData.push({
        biliUid: vtb.biliUid,
        name: vtb.name,
        face: vtb.face,
        roomId: (liveInfo && liveInfo.roomId) || vtb.roomId || 0,
        isLive: liveInfo ? liveInfo.isLive : false,
        title: (liveInfo && liveInfo.title) || '',
        cover: (liveInfo && liveInfo.cover) || '',
        online: (liveInfo && liveInfo.online) || 0,
        updatedAt: now
      })
    }

    const batchOps = []
    for (const item of cacheData) {
      const existing = await db.collection('live_cache').where({ biliUid: item.biliUid }).get()
      if (existing.data.length > 0) {
        batchOps.push(db.collection('live_cache').doc(existing.data[0]._id).update({ data: item }))
      } else {
        batchOps.push(db.collection('live_cache').add({ data: item }))
      }
    }

    await Promise.all(batchOps)

    return {
      success: true,
      data: {
        total: cacheData.length,
        live: cacheData.filter(v => v.isLive).length,
        updated: now.toISOString()
      }
    }
  } catch (err) {
    console.error('更新直播缓存失败:', err)
    return { success: false, message: err.message }
  }
}
