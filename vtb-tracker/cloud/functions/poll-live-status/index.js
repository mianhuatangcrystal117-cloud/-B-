const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })
const db = cloud.database()
const _ = db.command
const https = require('https')

function request(url) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      headers: {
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
  const BATCH_SIZE = 50

  try {
    const vtbs = await db.collection('vtbs')
      .where({
        roomId: _.gt(0)
      })
      .limit(BATCH_SIZE)
      .get()

    if (vtbs.data.length === 0) {
      return { success: true, message: '没有需要检查的VTB' }
    }

    let statusChanges = []

    for (const vtb of vtbs.data) {
      try {
        const result = await request(
          `https://api.bilibili.com/room/v1/Room/get_info?room_id=${vtb.roomId}`
        )

        if (result.code === 0 && result.data) {
          const isLive = result.data.live_status === 1

          if (isLive !== vtb.isLive) {
            await db.collection('vtbs').doc(vtb._id).update({
              data: { isLive: isLive }
            })

            statusChanges.push({
              vtb: vtb,
              isLive: isLive,
              title: result.data.title || ''
            })

            if (isLive) {
              await notifyLiveStart(vtb, result.data)
            }
          }
        }

        await sleep(200)
      } catch (err) {
        console.error(`检查VTB ${vtb.name} 直播状态失败:`, err)
      }
    }

    return {
      success: true,
      data: {
        checked: vtbs.data.length,
        changes: statusChanges.length
      }
    }
  } catch (err) {
    console.error('轮询直播状态失败:', err)
    return { success: false, message: err.message }
  }
}

async function notifyLiveStart(vtb, liveInfo) {
  const userVtbs = await db.collection('user_vtbs').where({
    vtbBiliUid: vtb.biliUid,
    notifyLive: true
  }).get()

  for (const uv of userVtbs.data) {
    const user = await db.collection('users').where({ openId: uv.openId }).get()
    if (user.data.length > 0 && user.data[0].settings && user.data[0].settings.liveNotify) {
      const settings = user.data[0].settings
      if (!isInQuietHours(settings.quietStart, settings.quietEnd)) {
        try {
          await cloud.openapi.subscribeMessage.send({
            touser: uv.openId,
            templateId: 'template_live_id',
            page: `/pages/live-monitor/live-monitor`,
            data: {
              name1: { value: vtb.name },
              thing2: { value: (liveInfo.title || '直播中').substring(0, 20) },
              time3: { value: formatTime(new Date()) }
            }
          })
        } catch (err) {
          console.error('发送直播通知失败:', err)
        }
      }
    }
  }
}

function isInQuietHours(start, end) {
  const now = new Date()
  const h = now.getHours(), m = now.getMinutes()
  const current = h * 60 + m
  const [sh, sm] = (start || '23:00').split(':').map(Number)
  const [eh, em] = (end || '08:00').split(':').map(Number)
  const s = sh * 60 + sm
  const e = eh * 60 + em
  if (s <= e) return current >= s && current < e
  return current >= s || current < e
}

function formatTime(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}
