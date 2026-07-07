const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })
const db = cloud.database()
const https = require('https')

function request(url, sessdata) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      headers: {
        'Cookie': `SESSDATA=${sessdata}`,
        'User-Agent': 'Mozilla/5.0',
        'Referer': 'https://www.bilibili.com'
      }
    }, (res) => {
      let data = ''
      res.on('data', chunk => data += chunk)
      res.on('end', () => resolve(JSON.parse(data)))
    })
    req.on('error', reject)
    req.end()
  })
}

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()

  try {
    const userDoc = await db.collection('users').where({ openId: OPENID }).get()
    if (userDoc.data.length === 0) {
      return { success: false, message: '请先登录B站账号' }
    }

    const user = userDoc.data[0]
    const sessdata = user.sessdata

    let allFollows = []
    let pn = 1
    let hasMore = true

    while (hasMore) {
      const result = await request(
        `https://api.bilibili.com/x/relation/followings?vmid=${user.biliUid}&pn=${pn}&ps=50&order=desc`,
        sessdata
      )

      if (result.code === 0 && result.data && result.data.list) {
        allFollows = allFollows.concat(result.data.list)
        hasMore = result.data.list.length === 50
        pn++
      } else {
        hasMore = false
      }
    }

    const vtbsCollection = db.collection('vtbs')
    const userVtbsCollection = db.collection('user_vtbs')

    let addedCount = 0
    for (const follow of allFollows) {
      const existingVtb = await vtbsCollection.where({ biliUid: follow.mid }).get()

      if (existingVtb.data.length === 0) {
        await vtbsCollection.add({
          data: {
            biliUid: follow.mid,
            name: follow.uname,
            face: follow.face,
            roomId: 0,
            isLive: false,
            lastDynamicId: '',
            lastVideoBvid: '',
            lastCheckedAt: db.serverDate(),
            createdAt: db.serverDate()
          }
        })
      }

      const existingUserVtb = await userVtbsCollection.where({
        openId: OPENID,
        vtbBiliUid: follow.mid
      }).get()

      if (existingUserVtb.data.length === 0) {
        await userVtbsCollection.add({
          data: {
            openId: OPENID,
            vtbBiliUid: follow.mid,
            addedAt: db.serverDate(),
            notifyDynamic: true,
            notifyVideo: true,
            notifyLive: true
          }
        })
        addedCount++
      }
    }

    await db.collection('users').where({ openId: OPENID }).update({
      data: { lastSyncAt: db.serverDate() }
    })

    return {
      success: true,
      data: {
        total: allFollows.length,
        added: addedCount
      }
    }
  } catch (err) {
    console.error('同步关注列表失败:', err)
    return { success: false, message: err.message }
  }
}
