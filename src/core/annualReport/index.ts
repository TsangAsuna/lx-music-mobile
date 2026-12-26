import { Alert } from 'react-native'
import { getData, saveData } from '@/plugins/storage'
import { storageDataPrefix } from '@/config/constant'
import playerState from '@/store/player/state'
import { setNavActiveId } from '@/core/common'
import BackgroundTimer from 'react-native-background-timer'

export interface AnnualSongStat {
  id: string
  name: string
  singer: string
  album: string
  pic: string
  playCount: number
  listenMs: number
  firstPlayAt: number
  lastPlayAt: number
}

export interface AnnualArtistStat {
  name: string
  pic: string
  playCount: number
  listenMs: number
}

export interface AnnualAlbumStat {
  album: string
  singer: string
  pic: string
  playCount: number
  listenMs: number
}

export interface AnnualYearData {
  playCount: number
  listenMs: number
  days: Record<string, number>
  months: number[]
  hours: number[]
  songs: Record<string, AnnualSongStat>
  artists: Record<string, AnnualArtistStat>
}

export interface AnnualReportData {
  version: number
  years: Record<string, AnnualYearData>
}

export interface AnnualReportSummary {
  year: string
  hasData: boolean
  playCount: number
  listenMs: number
  playDays: number
  maxStreak: number
  topSongs: AnnualSongStat[]
  topArtists: AnnualArtistStat[]
  topAlbums: AnnualAlbumStat[]
  months: number[]
  hours: number[]
  bestMonth: number
  bestHour: number
  lateNightMs: number
  firstPlayDate: string
  topDay: { date: string, ms: number } | null
  totalSongs: number
  totalArtists: number
  mostPlayedSong: AnnualSongStat | null
  latestHour: number
  earliestHour: number
  avgDailyMs: number
  seasonRatio: {
    spring: number
    summer: number
    autumn: number
    winter: number
  }
}

interface MusicSnapshot {
  id: string
  name: string
  singer: string
  album: string
  pic: string
}

const DATA_VERSION = 1
const SONG_LIMIT = 500
const ARTIST_LIMIT = 200
const FLUSH_INTERVAL = 5000
const SAVE_EVERY_TICKS = 6 // 内存每 5 秒累计一次，每 6 次（30 秒）落盘一次

let reportData: AnnualReportData | null = null
let initPromise: Promise<AnnualReportData> | null = null

let playingSong: MusicSnapshot | null = null
let playingSince = 0
let playCounted = false
let flushTimer: number | null = null
let saveTick = 0
let isDirty = false
let isInited = false

const createEmptyYearData = (): AnnualYearData => ({
  playCount: 0,
  listenMs: 0,
  days: {},
  months: Array.from({ length: 12 }, () => 0),
  hours: Array.from({ length: 24 }, () => 0),
  songs: {},
  artists: {},
})

const createEmptyReportData = (): AnnualReportData => ({
  version: DATA_VERSION,
  years: {},
})

const normalizeYearData = (yearData: Partial<AnnualYearData> | undefined): AnnualYearData => {
  const base = createEmptyYearData()
  if (!yearData) return base
  return {
    playCount: yearData.playCount ?? 0,
    listenMs: yearData.listenMs ?? 0,
    days: yearData.days ?? {},
    months: Array.isArray(yearData.months) && yearData.months.length == 12 ? yearData.months : base.months,
    hours: Array.isArray(yearData.hours) && yearData.hours.length == 24 ? yearData.hours : base.hours,
    songs: yearData.songs ?? {},
    artists: yearData.artists ?? {},
  }
}

export const initAnnualReport = async(): Promise<AnnualReportData> => {
  if (isInited && reportData) return reportData
  if (!initPromise) {
    initPromise = getData<AnnualReportData>(storageDataPrefix.annualReport).then((saved) => {
      const next = createEmptyReportData()
      if (saved && saved.version === DATA_VERSION && saved.years) {
        for (const year of Object.keys(saved.years)) {
          next.years[year] = normalizeYearData(saved.years[year])
        }
      }
      reportData = next
      isInited = true
      return next
    }).catch(() => {
      reportData = createEmptyReportData()
      isInited = true
      return reportData
    })
  }
  return initPromise
}

const getReportDataSync = (): AnnualReportData => {
  if (!reportData) reportData = createEmptyReportData()
  return reportData
}

const getYearData = (ts: number): AnnualYearData => {
  const data = getReportDataSync()
  const year = String(new Date(ts).getFullYear())
  let yearData = data.years[year]
  if (!yearData) {
    yearData = data.years[year] = createEmptyYearData()
  }
  return yearData
}

const formatDayKey = (ts: number) => {
  const date = new Date(ts)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const markDirty = () => {
  isDirty = true
}

const pruneYearData = (yearData: AnnualYearData) => {
  const songs = Object.values(yearData.songs)
  if (songs.length > SONG_LIMIT) {
    songs.sort((a, b) => (b.listenMs + b.playCount * 1000) - (a.listenMs + a.playCount * 1000))
    const keep = new Set(songs.slice(0, SONG_LIMIT).map(song => song.id))
    for (const id of Object.keys(yearData.songs)) {
      if (!keep.has(id)) delete yearData.songs[id]
    }
  }
  const artists = Object.values(yearData.artists)
  if (artists.length > ARTIST_LIMIT) {
    artists.sort((a, b) => (b.listenMs + b.playCount * 1000) - (a.listenMs + a.playCount * 1000))
    const keep = new Set(artists.slice(0, ARTIST_LIMIT).map(artist => artist.name))
    for (const name of Object.keys(yearData.artists)) {
      if (!keep.has(name)) delete yearData.artists[name]
    }
  }
}

const saveNow = async() => {
  if (!isDirty || !reportData) return
  isDirty = false
  for (const year of Object.keys(reportData.years)) {
    pruneYearData(reportData.years[year])
  }
  try {
    await saveData(storageDataPrefix.annualReport, reportData)
  } catch (err) {
    console.log('save annual report data error', err)
    // eslint-disable-next-line require-atomic-updates
    isDirty = true
  }
}

const getCurrentMusicSnapshot = (): MusicSnapshot | null => {
  const musicInfo = playerState.playMusicInfo.musicInfo
  if (!musicInfo) return null
  const info = 'progress' in musicInfo ? musicInfo.metadata.musicInfo : musicInfo
  if (!info?.id) return null
  return {
    id: String(info.id),
    name: info.name || '',
    singer: info.singer || '',
    album: info.meta?.albumName || '',
    pic: info.meta?.picUrl ?? '',
  }
}

const VOCALOID_NAME_RXP = /初音ミク|初音|鏡音リン|鏡音レン|鏡音|巡音ルカ|巡音|重音テト|音街ウナ|ずんだもん|結月ゆかり|弦巻マキ|紲星あかり|琴葉|東北ずん子|東北きりたん|東北イタコ|波音リツ|雨晴はう|冥鳴ひまり|さとうささら|すずきつづみ|春歌ナナ|猫使|白上虎太郎|四国めたん|九州そら|後鬼|裏声ミク|可不|星界|GUMI|flower|VOCALOID|ボカロ/i
const VOCALOID_EXACT = new Set(['meiko', 'kaito', 'ia', 'lily', 'vy1', 'vy2'])
const isVocaloidName = (name: string) => VOCALOID_NAME_RXP.test(name) || VOCALOID_EXACT.has(name.toLowerCase())

/**
 * 解析歌手：Vocaloid 曲目精确到 P 主，避免把初音未来等声库名当作歌手
 */
export const resolveArtist = (singer: string) => {
  const tokens = singer.split(/[、,，/／&]/).map(t => t.trim()).filter(Boolean)
  if (tokens.length < 2) return singer
  const producers = tokens.filter(t => !isVocaloidName(t))
  return producers.length ? producers.join('、') : singer
}

const recordPlay = (snapshot: MusicSnapshot, ts: number) => {
  const yearData = getYearData(ts)
  yearData.playCount++
  const artistName = resolveArtist(snapshot.singer) || '未知歌手'

  let song = yearData.songs[snapshot.id]
  if (!song) {
    song = yearData.songs[snapshot.id] = {
      ...snapshot,
      playCount: 0,
      listenMs: 0,
      firstPlayAt: ts,
      lastPlayAt: ts,
    }
  }
  song.name = snapshot.name
  song.singer = artistName
  song.album = snapshot.album
  if (snapshot.pic) song.pic = snapshot.pic
  song.playCount++
  song.lastPlayAt = ts
  if (!song.firstPlayAt) song.firstPlayAt = ts

  let artist = yearData.artists[artistName]
  if (!artist) {
    artist = yearData.artists[artistName] = {
      name: artistName,
      pic: snapshot.pic || '',
      playCount: 0,
      listenMs: 0,
    }
  }
  if (!artist.pic && snapshot.pic) artist.pic = snapshot.pic
  artist.playCount++

  markDirty()
}

const recordListenTime = (snapshot: MusicSnapshot, ts: number, deltaMs: number) => {
  if (deltaMs <= 0) return
  const yearData = getYearData(ts)
  yearData.listenMs += deltaMs

  const song = yearData.songs[snapshot.id]
  if (song) song.listenMs += deltaMs

  const artistName = resolveArtist(snapshot.singer) || '未知歌手'
  let artist = yearData.artists[artistName]
  if (!artist) {
    artist = yearData.artists[artistName] = {
      name: artistName,
      pic: snapshot.pic || '',
      playCount: 0,
      listenMs: 0,
    }
  }
  if (!artist.pic && snapshot.pic) artist.pic = snapshot.pic
  artist.listenMs += deltaMs

  const date = new Date(ts)
  const dayKey = formatDayKey(ts)
  yearData.days[dayKey] = (yearData.days[dayKey] ?? 0) + deltaMs
  yearData.months[date.getMonth()] += deltaMs
  yearData.hours[date.getHours()] += deltaMs

  markDirty()
}

const flushPlaying = (ts = Date.now()) => {
  if (!playingSong || !playingSince) return
  const delta = ts - playingSince
  if (delta > 0) recordListenTime(playingSong, playingSince, delta)
  playingSince = ts
}

const startFlushTimer = () => {
  if (flushTimer != null) return
  saveTick = 0
  flushTimer = BackgroundTimer.setInterval(() => {
    if (!playingSong) return
    flushPlaying()
    if (++saveTick >= SAVE_EVERY_TICKS) {
      saveTick = 0
      void saveNow()
    }
  }, FLUSH_INTERVAL)
}

const stopFlushTimer = () => {
  if (flushTimer == null) return
  BackgroundTimer.clearInterval(flushTimer)
  flushTimer = null
}

const handlePlay = () => {
  const snapshot = getCurrentMusicSnapshot()
  if (!snapshot) return
  const ts = Date.now()
  if (!playCounted) {
    recordPlay(snapshot, ts)
    playCounted = true
  }
  if (!playingSong) {
    playingSong = snapshot
    playingSince = ts
    startFlushTimer()
  }
  markDirty()
}

const handlePause = () => {
  flushPlaying()
  playingSong = null
  playingSince = 0
  stopFlushTimer()
  void saveNow()
}

const handleMusicToggled = () => {
  flushPlaying()
  playingSong = null
  playingSince = 0
  playCounted = false
  stopFlushTimer()
  void saveNow()
}

const handlePlayerEnded = () => {
  flushPlaying()
  playingSong = null
  playingSince = 0
  playCounted = false
  stopFlushTimer()
  void saveNow()
}

let isTrackerInited = false
export const initAnnualReportTracker = () => {
  if (isTrackerInited) return
  isTrackerInited = true

  global.app_event.on('play', handlePlay)
  global.app_event.on('pause', handlePause)
  global.app_event.on('stop', handlePause)
  global.app_event.on('error', handlePause)
  global.app_event.on('musicToggled', handleMusicToggled)
  global.app_event.on('playerEnded', handlePlayerEnded)
}

const calcMaxStreak = (days: Record<string, number>) => {
  const dayList = Object.keys(days).filter(key => days[key] > 0).sort()
  let maxStreak = 0
  let currentStreak = 0
  let prevTime = 0
  for (const day of dayList) {
    const [year, month, date] = day.split('-').map(Number)
    const time = new Date(year, month - 1, date).getTime()
    if (prevTime && time - prevTime == 86400000) {
      currentStreak++
    } else {
      currentStreak = 1
    }
    if (currentStreak > maxStreak) maxStreak = currentStreak
    prevTime = time
  }
  return maxStreak
}

export const getAnnualReportYears = (): string[] => {
  const data = getReportDataSync()
  const years = Object.keys(data.years).filter(year => (data.years[year].listenMs ?? 0) > 0 || (data.years[year].playCount ?? 0) > 0)
  const currentYear = String(new Date().getFullYear())
  if (!years.includes(currentYear)) years.push(currentYear)
  return years.sort((a, b) => Number(b) - Number(a))
}

export const getAnnualReportSummary = (year: string): AnnualReportSummary => {
  const data = getReportDataSync()
  const yearData = data.years[year] ?? createEmptyYearData()
  const songs = Object.values(yearData.songs)
  const artists = Object.values(yearData.artists)

  const topSongs = [...songs].sort((a, b) => {
    if (b.listenMs != a.listenMs) return b.listenMs - a.listenMs
    return b.playCount - a.playCount
  }).slice(0, 10)

  const topArtists = [...artists].sort((a, b) => {
    if (b.listenMs != a.listenMs) return b.listenMs - a.listenMs
    return b.playCount - a.playCount
  }).slice(0, 10)

  const albumMap: Record<string, AnnualAlbumStat> = {}
  for (const song of songs) {
    const album = (song.album || '').trim()
    if (!album) continue
    const key = `${album}__${song.singer || ''}`
    let item = albumMap[key]
    if (!item) {
      item = albumMap[key] = {
        album,
        singer: song.singer || '',
        pic: song.pic || '',
        playCount: 0,
        listenMs: 0,
      }
    }
    if (!item.pic && song.pic) item.pic = song.pic
    item.playCount += song.playCount
    item.listenMs += song.listenMs
  }
  const topAlbums = Object.values(albumMap).sort((a, b) => {
    if (b.listenMs != a.listenMs) return b.listenMs - a.listenMs
    return b.playCount - a.playCount
  }).slice(0, 5)

  let bestMonth = 0
  let bestMonthValue = 0
  yearData.months.forEach((value, index) => {
    if (value > bestMonthValue) {
      bestMonthValue = value
      bestMonth = index + 1
    }
  })

  let bestHour = 0
  let bestHourValue = 0
  yearData.hours.forEach((value, index) => {
    if (value > bestHourValue) {
      bestHourValue = value
      bestHour = index
    }
  })

  let lateNightMs = 0
  for (let hour = 0; hour < 24; hour++) {
    if (hour >= 22 || hour < 5) lateNightMs += yearData.hours[hour]
  }

  const totalMs = yearData.listenMs
  const getSeasonMs = (monthIndexes: number[]) => monthIndexes.reduce((total, index) => total + yearData.months[index], 0)
  const springMs = getSeasonMs([2, 3, 4])
  const summerMs = getSeasonMs([5, 6, 7])
  const autumnMs = getSeasonMs([8, 9, 10])
  const winterMs = getSeasonMs([11, 0, 1])
  const toPercent = (ms: number) => totalMs ? Math.round(ms / totalMs * 100) : 0

  const playDayList = Object.keys(yearData.days).filter(key => yearData.days[key] > 0).sort()
  const firstPlayDate = playDayList.length ? playDayList[0] : ''

  let topDay: { date: string, ms: number } | null = null
  for (const day of playDayList) {
    const ms = yearData.days[day]
    if (!topDay || ms > topDay.ms) topDay = { date: day, ms }
  }

  const mostPlayedSong = [...songs].sort((a, b) => b.playCount - a.playCount || b.listenMs - a.listenMs)[0] ?? null
  let latestHour = -1
  let earliestHour = -1
  for (let hour = 0; hour < 24; hour++) {
    if (yearData.hours[hour] > 0) {
      if (earliestHour < 0) earliestHour = hour
      latestHour = hour
    }
  }
  const avgDailyMs = playDayList.length ? Math.round(totalMs / playDayList.length) : 0

  return {
    year,
    hasData: yearData.listenMs > 0 || yearData.playCount > 0,
    playCount: yearData.playCount,
    listenMs: yearData.listenMs,
    playDays: playDayList.length,
    maxStreak: calcMaxStreak(yearData.days),
    topSongs,
    topArtists,
    topAlbums,
    months: yearData.months,
    hours: yearData.hours,
    bestMonth,
    bestHour,
    lateNightMs,
    firstPlayDate,
    topDay,
    totalSongs: songs.length,
    totalArtists: artists.length,
    mostPlayedSong,
    latestHour,
    earliestHour,
    avgDailyMs,
    seasonRatio: {
      spring: toPercent(springMs),
      summer: toPercent(summerMs),
      autumn: toPercent(autumnMs),
      winter: toPercent(winterMs),
    },
  }
}

export const formatListenDuration = (ms: number) => {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  if (hours > 0) return `${hours}小时${minutes}分钟`
  if (minutes > 0) return `${minutes}分钟`
  return `${totalSeconds}秒`
}

export const formatListenMinutes = (ms: number) => Math.round(ms / 60000)

const OPEN_MONTH = 11
const OPEN_DAY = 31
const OPEN_HOUR = 6
export const getAnnualReportOpenTime = (year: number) => new Date(year, OPEN_MONTH, OPEN_DAY, OPEN_HOUR).getTime()
export const isAnnualReportOpen = (year: number) => Date.now() >= getAnnualReportOpenTime(year)
export const formatCountdown = (ms: number) => {
  if (ms <= 0) return ''
  const totalMinutes = Math.ceil(ms / 60000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}天${hours}小时`
  if (hours > 0) return `${hours}小时${minutes}分钟`
  return `${minutes}分钟`
}

/**
 * 年度听歌报告预告弹窗：每年 12 月 31 日 06:00 开放
 */
export const showAnnualReportNotice = async() => {
  if (await getData(storageDataPrefix.annualReportNotice)) return
  const year = new Date().getFullYear()
  const openText = `${OPEN_MONTH + 1}月${OPEN_DAY}日 0${OPEN_HOUR}:00`
  const setNoTip = () => { void saveData(storageDataPrefix.annualReportNotice, true) }
  if (!isAnnualReportOpen(year)) {
    Alert.alert('年度听歌报告预告', `${year} 年度听歌报告将于 ${openText} 开放，敬请期待。`, [
      { text: '不再提示', style: 'cancel', onPress: setNoTip },
      { text: '知道了' },
    ])
  } else {
    Alert.alert('年度听歌报告已开放', `${year} 年度听歌报告已开放，去看看这一年你听了多少歌吧。`, [
      { text: '不再提示', style: 'destructive', onPress: setNoTip },
      { text: '取消', style: 'cancel' },
      { text: '进入年度报告', onPress: () => { setNavActiveId('nav_annual') } },
    ])
  }
}
