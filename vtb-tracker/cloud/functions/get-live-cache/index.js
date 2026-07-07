const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })
const db = cloud.database()

exports.main = async (event) => {
  try {
    const { mids } = event

    if (mids && mids.length > 0) {
      const results = []
      for (let i = 0; i < mids.length; i += 20) {
        const batch = mids.slice(i, i + 20)
        const res = await db.collection('live_cache')
          .where({ biliUid: db.command.in(batch) })
          .get()
        results.push(...res.data)
      }
      return { success: true, data: results }
    } else {
      const res = await db.collection('live_cache').limit(500).get()
      return { success: true, data: res.data }
    }
  } catch (err) {
    return { success: false, message: err.message }
  }
}
