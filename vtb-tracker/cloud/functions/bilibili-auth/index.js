const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { sessdata } = event

  try {
    const https = require('https')
    const navInfo = await new Promise((resolve, reject) => {
      const req = https.request({
        hostname: 'api.bilibili.com',
        path: '/x/web-interface/nav',
        method: 'GET',
        headers: {
          'Cookie': `SESSDATA=${sessdata}`,
          'User-Agent': 'Mozilla/5.0'
        }
      }, (res) => {
        let data = ''
        res.on('data', chunk => data += chunk)
        res.on('end', () => resolve(JSON.parse(data)))
      })
      req.on('error', reject)
      req.end()
    })

    if (navInfo.code !== 0) {
      return { success: false, message: 'SESSDATA无效' }
    }

    const biliUser = navInfo.data
    const userCollection = db.collection('users')

    const existing = await userCollection.where({ openId: OPENID }).get()

    const userData = {
      openId: OPENID,
      biliUid: biliUser.mid,
      biliName: biliUser.uname,
      biliFace: biliUser.face,
      sessdata: sessdata,
      lastSyncAt: db.serverDate(),
      updatedAt: db.serverDate()
    }

    if (existing.data.length > 0) {
      await userCollection.where({ openId: OPENID }).update({
        data: userData
      })
    } else {
      userData.createdAt = db.serverDate()
      userData.settings = {
        dynamicNotify: true,
        videoNotify: true,
        liveNotify: true,
        quietStart: '23:00',
        quietEnd: '08:00'
      }
      await userCollection.add({ data: userData })
    }

    return {
      success: true,
      data: {
        mid: biliUser.mid,
        uname: biliUser.uname,
        face: biliUser.face
      }
    }
  } catch (err) {
    console.error('登录失败:', err)
    return { success: false, message: err.message }
  }
}
