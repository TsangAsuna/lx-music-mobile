import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { View, ScrollView, TouchableOpacity } from 'react-native'
import { useTheme } from '@/store/theme/hook'
import { createStyle } from '@/utils/tools'
import { useBackHandler } from '@/utils/hooks/useBackHandler'
import commonState from '@/store/common/state'
import { setNavActiveId } from '@/core/common'
import Text from '@/components/common/Text'
import Image from '@/components/common/Image'
import {
  initAnnualReport,
  getAnnualReportSummary,
  getAnnualReportYears,
  getAnnualReportOpenTime,
  isAnnualReportOpen,
  formatCountdown,
  formatListenDuration,
  formatListenMinutes,
  type AnnualReportSummary,
} from '@/core/annualReport'

const TABS = [
  { id: 'stats', label: '统计' },
  { id: 'report', label: '年度报告' },
] as const
type TabId = typeof TABS[number]['id']

const BAR_MAX_HEIGHT = 110

interface RankRow {
  key: string
  title: string
  sub: string
  pic?: string
  right: string
  rightSub?: string
}

const listenValue = (ms: number) => ms >= 60000 ? formatListenMinutes(ms) : Math.round(ms / 1000)
const listenUnit = (ms: number) => ms >= 60000 ? '分钟' : '秒'
const hourText = (hour: number) => `${String(hour).padStart(2, '0')}:00`

const Cover = memo(({ pic, size = 44, round = false }: { pic?: string, size?: number, round?: boolean }) => (
  <Image url={pic} style={{ width: size, height: size, borderRadius: round ? size / 2 : 8 }} resizeMode="cover" />
))

const Section = memo(({ title, children }: { title: string, children: React.ReactNode }) => {
  const theme = useTheme()
  return (
    <View style={{ ...styles.section, backgroundColor: theme['c-content-background'], borderColor: theme['c-border-background'] }}>
      <View style={styles.sectionHeader}>
        <View style={{ ...styles.sectionLine, backgroundColor: theme['c-primary'] }} />
        <Text size={17} style={styles.bold}>{title}</Text>
      </View>
      {children}
    </View>
  )
})

const StatItem = memo(({ value, unit, label }: { value: string | number, unit?: string, label: string }) => {
  const theme = useTheme()
  return (
    <View style={styles.statItem}>
      <View style={styles.statValueRow}>
        <Text size={22} style={styles.bold} color={theme['c-primary']} numberOfLines={1}>{value}</Text>
        {unit ? <Text size={12} style={styles.statUnit} color={theme['c-font-label']} numberOfLines={1}>{unit}</Text> : null}
      </View>
      <Text size={12} color={theme['c-font-label']} numberOfLines={1}>{label}</Text>
    </View>
  )
})

const RankList = memo(({ rows, round = false }: { rows: RankRow[], round?: boolean }) => {
  const theme = useTheme()
  return (
    <View>
      {rows.map((row, index) => (
        <View key={row.key} style={{ ...styles.rankRow, borderBottomColor: theme['c-border-background'] }}>
          <Text size={17} style={styles.rankIndex} color={index < 3 ? theme['c-primary'] : theme['c-font-label']}>{index + 1}</Text>
          <Cover pic={row.pic} round={round} />
          <View style={styles.rankInfo}>
            <Text size={15} numberOfLines={1}>{row.title}</Text>
            <Text size={12} numberOfLines={1} color={theme['c-font-label']}>{row.sub}</Text>
          </View>
          <View style={styles.rankStat}>
            <Text size={13} color={theme['c-primary']}>{row.right}</Text>
            {row.rightSub ? <Text size={11} color={theme['c-font-label']}>{row.rightSub}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  )
})

const BarChart = memo(({ values, highlight, caption, monthMode }: { values: number[], highlight: number, caption: string, monthMode: boolean }) => {
  const theme = useTheme()
  const max = Math.max(...values, 1)
  return (
    <View>
      <View style={styles.barChart}>
        {values.map((value, index) => (
          <View key={index} style={styles.barColumn}>
            <View style={styles.barTrack}>
              <View style={{
                ...styles.bar,
                height: Math.max(value > 0 ? 4 : 0, Math.round(value / max * BAR_MAX_HEIGHT)),
                backgroundColor: index == highlight ? theme['c-primary'] : theme['c-primary-alpha-400'],
              }} />
            </View>
            {monthMode || (index % 6) == 0
              ? <Text size={9} color={theme['c-font-label']}>{monthMode ? index + 1 : index}</Text>
              : <Text size={9}> </Text>}
          </View>
        ))}
      </View>
      {caption ? <Text size={13} style={styles.caption}>{caption}</Text> : null}
    </View>
  )
})

const SeasonBars = memo(({ seasonRatio }: { seasonRatio: AnnualReportSummary['seasonRatio'] }) => {
  const theme = useTheme()
  const items = [
    { label: '春', value: seasonRatio.spring },
    { label: '夏', value: seasonRatio.summer },
    { label: '秋', value: seasonRatio.autumn },
    { label: '冬', value: seasonRatio.winter },
  ]
  return (
    <View style={styles.seasonRow}>
      {items.map(item => (
        <View key={item.label} style={styles.seasonItem}>
          <Text size={28} style={styles.bold} color={theme['c-primary']}>{item.value}%</Text>
          <Text size={14} color={theme['c-font-label']}>{item.label}季</Text>
        </View>
      ))}
    </View>
  )
})

const Overview = memo(({ summary }: { summary: AnnualReportSummary }) => {
  const theme = useTheme()
  return (
    <View style={{ ...styles.card, backgroundColor: theme['c-primary-background'], borderColor: theme['c-border-background'] }}>
      <Text size={12} color={theme['c-font-label']}>LX MUSIC · YEAR IN REVIEW</Text>
      <Text size={34} style={styles.bigYear} color={theme['c-primary']}>{summary.year}</Text>
      <Text size={20} style={styles.bold}>听歌统计</Text>
      <Text size={13} color={theme['c-font-label']} style={styles.subText}>这一年，音乐陪你走过了 {summary.playDays} 天</Text>
      <View style={styles.statsRow}>
        <StatItem value={summary.playCount} unit="首" label="听歌总数" />
        <StatItem value={listenValue(summary.listenMs)} unit={listenUnit(summary.listenMs)} label="听歌时长" />
        <StatItem value={summary.playDays} unit="天" label="陪伴天数" />
      </View>
      <View style={styles.statsRow}>
        <StatItem value={listenValue(summary.avgDailyMs)} unit={listenUnit(summary.avgDailyMs)} label="平均每天" />
        <StatItem value={summary.maxStreak} unit="天" label="最长连续" />
        <StatItem value={summary.totalSongs} unit="首" label="听过歌曲" />
      </View>
    </View>
  )
})

const Footprint = memo(({ summary }: { summary: AnnualReportSummary }) => {
  const theme = useTheme()
  const rows: Array<[string, string]> = [
    ['最长连续听歌', `${summary.maxStreak} 天`],
    ['第一次听歌', summary.firstPlayDate || '-'],
    ['听歌最多的一天', summary.topDay ? `${summary.topDay.date}（${formatListenDuration(summary.topDay.ms)}）` : '-'],
    ['平均每天听歌', formatListenDuration(summary.avgDailyMs)],
    ['单曲循环最多', summary.mostPlayedSong ? `《${summary.mostPlayedSong.name}》${summary.mostPlayedSong.playCount} 次` : '-'],
    ['最晚听歌时刻', summary.latestHour >= 0 ? hourText(summary.latestHour) : '-'],
    ['最早听歌时刻', summary.earliestHour >= 0 ? hourText(summary.earliestHour) : '-'],
    ['听过的歌曲 / 歌手', `${summary.totalSongs} 首 / ${summary.totalArtists} 位`],
  ]
  return (
    <Section title="你的听歌足迹">
      {rows.map(([label, value]) => (
        <View key={label} style={styles.footprintRow}>
          <Text size={14}>{label}</Text>
          <Text size={14} color={theme['c-primary']} style={styles.footprintValue}>{value}</Text>
        </View>
      ))}
    </Section>
  )
})

const Sections = memo(({ summary }: { summary: AnnualReportSummary }) => {
  const songRows: RankRow[] = summary.topSongs.map(song => ({
    key: song.id,
    title: song.name || '未知歌曲',
    sub: `${song.singer || '未知歌手'}${song.album ? ` · ${song.album}` : ''}`,
    pic: song.pic,
    right: `${song.playCount} 次`,
    rightSub: formatListenDuration(song.listenMs),
  }))
  const artistRows: RankRow[] = summary.topArtists.map(artist => ({
    key: artist.name,
    title: artist.name,
    sub: `播放 ${artist.playCount} 次`,
    pic: artist.pic,
    right: formatListenDuration(artist.listenMs),
  }))
  const albumRows: RankRow[] = summary.topAlbums.map(album => ({
    key: `${album.album}_${album.singer}`,
    title: album.album,
    sub: album.singer || '未知歌手',
    pic: album.pic,
    right: `${album.playCount} 次`,
    rightSub: formatListenDuration(album.listenMs),
  }))
  const lateNightRatio = Math.round(summary.lateNightMs / Math.max(summary.listenMs, 1) * 100)
  return (
    <>
      <Section title="你的年度歌曲 TOP10">
        <RankList rows={songRows} />
      </Section>
      <Section title="你的年度歌手 TOP10">
        <RankList rows={artistRows} round />
      </Section>
      {albumRows.length
        ? (
          <Section title="你的年度专辑 TOP5">
            <RankList rows={albumRows} />
          </Section>
          )
        : null}
      <Section title={`${summary.year} 月度听歌`}>
        <BarChart
          values={summary.months}
          highlight={summary.bestMonth - 1}
          monthMode
          caption={summary.bestMonth ? `${summary.bestMonth} 月是你听歌最长的月份` : ''}
        />
      </Section>
      <Section title={`${summary.year} 最爱听歌时段`}>
        <BarChart
          values={summary.hours}
          highlight={summary.bestHour}
          monthMode={false}
          caption={`你最常在 ${hourText(summary.bestHour)} - ${hourText((summary.bestHour + 1) % 24)} 听歌\n深夜时段（22:00-05:00）听歌占比 ${lateNightRatio}%`}
        />
      </Section>
      <Section title={`${summary.year} 四季听歌占比`}>
        <SeasonBars seasonRatio={summary.seasonRatio} />
      </Section>
      <Footprint summary={summary} />
    </>
  )
})

const Hero = memo(({ summary }: { summary: AnnualReportSummary }) => {
  const covers = useMemo(() => summary.topSongs.map(song => song.pic).filter(Boolean).slice(0, 9), [summary])
  const stats = [
    { value: summary.playCount, unit: '首', label: '听歌总数' },
    { value: listenValue(summary.listenMs), unit: listenUnit(summary.listenMs), label: '听歌时长' },
    { value: summary.playDays, unit: '天', label: '陪伴天数' },
  ]
  return (
    <View style={styles.hero}>
      <View style={styles.heroCircle1} />
      <View style={styles.heroCircle2} />
      <Text size={12} color="rgba(255,255,255,0.65)">LX MUSIC · YEAR IN REVIEW</Text>
      <Text size={42} style={styles.bigYear} color="#fff">{summary.year}</Text>
      <Text size={22} style={styles.bold} color="#fff">年度听歌报告</Text>
      <View style={styles.collage}>
        {covers.map((pic, index) => <Image key={index} url={pic} style={styles.collageItem} resizeMode="cover" />)}
      </View>
      <View style={styles.statsRow}>
        {stats.map(item => (
          <View key={item.label} style={styles.heroStatItem}>
            <Text size={24} style={styles.bold} color="#fff" numberOfLines={1}>{item.value}</Text>
            <Text size={12} color="rgba(255,255,255,0.75)" numberOfLines={1}>{item.label}({item.unit})</Text>
          </View>
        ))}
      </View>
    </View>
  )
})

const Preview = memo(({ year, now }: { year: string, now: number }) => {
  const theme = useTheme()
  const remain = formatCountdown(getAnnualReportOpenTime(Number(year)) - now)
  return (
    <View style={{ ...styles.card, ...styles.center, backgroundColor: theme['c-content-background'], borderColor: theme['c-border-background'] }}>
      <Text size={12} color={theme['c-font-label']}>LX MUSIC · YEAR IN REVIEW</Text>
      <Text size={36} style={styles.bigYear} color={theme['c-primary']}>{year}</Text>
      <Text size={20} style={styles.bold}>年度听歌报告</Text>
      <Text size={14} color={theme['c-font-label']} style={styles.subText}>将于 12月31日 06:00 开放</Text>
      {remain ? <Text size={14} color={theme['c-primary']} style={styles.subText}>距离开放还有 {remain}</Text> : null}
      <Text size={12} color={theme['c-font-label']} style={styles.subText}>先到「统计」看看今年的听歌数据吧</Text>
    </View>
  )
})

const Empty = memo(() => {
  const theme = useTheme()
  return (
    <View style={styles.empty}>
      <Text size={16} style={styles.bold}>今年还没有听歌记录</Text>
      <Text size={13} color={theme['c-font-label']} style={styles.emptyDesc}>去播放几首歌吧，你的年度听歌报告会自动生成</Text>
    </View>
  )
})

const YearSelector = memo(({ years, year, onChange }: { years: string[], year: string, onChange: (year: string) => void }) => {
  const theme = useTheme()
  if (years.length <= 1) return null
  return (
    <View style={styles.yearRow}>
      {years.map(item => (
        <TouchableOpacity
          key={item}
          style={{ ...styles.yearBtn, backgroundColor: item == year ? theme['c-primary'] : theme['c-primary-background'] }}
          onPress={() => { onChange(item) }}
        >
          <Text size={13} color={item == year ? theme['c-content-background'] : theme['c-font']}>{item}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
})

const TabBar = memo(({ tab, onChange }: { tab: TabId, onChange: (id: TabId) => void }) => {
  const theme = useTheme()
  return (
    <View style={{ ...styles.tabBar, borderBottomColor: theme['c-border-background'] }}>
      {TABS.map(item => (
        <TouchableOpacity key={item.id} style={styles.tabBtn} onPress={() => { if (item.id != tab) onChange(item.id) }}>
          <Text size={15} color={item.id == tab ? theme['c-primary-font'] : theme['c-font']} style={styles.bold}>{item.label}</Text>
          <View style={{ ...styles.tabLine, backgroundColor: item.id == tab ? theme['c-primary'] : 'transparent' }} />
        </TouchableOpacity>
      ))}
    </View>
  )
})

export default memo(() => {
  const theme = useTheme()
  const [tab, setTab] = useState<TabId>('stats')
  const [years, setYears] = useState<string[]>([])
  const [year, setYear] = useState('')
  const [summary, setSummary] = useState<AnnualReportSummary | null>(null)
  const [now, setNow] = useState(Date.now())

  useBackHandler(useCallback(() => {
    if (Object.keys(commonState.componentIds).length == 1 && commonState.navActiveId == 'nav_annual') {
      setNavActiveId(commonState.lastNavActiveId)
      return true
    }
    return false
  }, []))

  const refresh = useCallback(() => {
    if (!year) return
    setSummary(getAnnualReportSummary(year))
    setNow(Date.now())
  }, [year])

  useEffect(() => {
    let isUnmounted = false
    void initAnnualReport().then(() => {
      if (isUnmounted) return
      const yearList = getAnnualReportYears()
      setYears(yearList)
      setYear(yearList[0] ?? String(new Date().getFullYear()))
    })
    return () => { isUnmounted = true }
  }, [])

  useEffect(() => {
    if (!year) return
    setSummary(getAnnualReportSummary(year))
  }, [year])

  useEffect(() => {
    const handleNavIdUpdate = (id: typeof commonState.navActiveId) => {
      if (id == 'nav_annual') refresh()
    }
    global.state_event.on('navActiveIdUpdated', handleNavIdUpdate)
    return () => { global.state_event.off('navActiveIdUpdated', handleNavIdUpdate) }
  }, [refresh])

  useEffect(() => {
    const timer = setInterval(() => {
      if (commonState.navActiveId == 'nav_annual') refresh()
    }, 15000)
    return () => { clearInterval(timer) }
  }, [refresh])

  useEffect(() => {
    if (tab != 'report' || !year || isAnnualReportOpen(Number(year))) return
    const timer = setInterval(() => { setNow(Date.now()) }, 30000)
    return () => { clearInterval(timer) }
  }, [tab, year])

  const keyword = useMemo(() => {
    if (!summary || !summary.hasData) return ''
    if (summary.lateNightMs / Math.max(summary.listenMs, 1) >= 0.3) return '深夜听歌人'
    const topArtist = summary.topArtists[0]
    const topSong = summary.topSongs[0]
    if (topArtist) return `${topArtist.name} 的忠实听众`
    if (topSong) return `循环《${topSong.name}》`
    return '音乐陪伴者'
  }, [summary])

  const reportOpen = year ? isAnnualReportOpen(Number(year)) : false

  const content = useMemo(() => {
    if (!summary) return null
    if (tab === 'stats') {
      if (!summary.hasData) return <Empty />
      return (
        <>
          <Overview summary={summary} />
          <Sections summary={summary} />
        </>
      )
    }
    if (!reportOpen) return <Preview year={year} now={now} />
    if (!summary.hasData) return <Empty />
    return (
      <>
        <Hero summary={summary} />
        <View style={{ ...styles.card, ...styles.center, backgroundColor: theme['c-content-background'], borderColor: theme['c-border-background'] }}>
          <Text size={13} color={theme['c-font-label']}>年度关键词</Text>
          <Text size={24} style={styles.bold} color={theme['c-primary']}>{keyword}</Text>
        </View>
        <Sections summary={summary} />
        <Text size={12} color={theme['c-font-label']} style={styles.footer}>
          数据来自本机播放记录，仅保存在本机{'\n'}世界很快，音乐可以慢一点
        </Text>
      </>
    )
  }, [summary, tab, reportOpen, year, now, theme, keyword])

  return (
    <View style={styles.container}>
      <TabBar tab={tab} onChange={(id) => { setTab(id); refresh() }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <YearSelector years={years} year={year} onChange={setYear} />
        {content}
      </ScrollView>
    </View>
  )
})

const styles = createStyle({
  container: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 10,
  },
  tabLine: {
    height: 3,
    width: 28,
    borderRadius: 2,
    marginTop: 6,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingLeft: 15,
    paddingRight: 15,
    paddingTop: 10,
    paddingBottom: 40,
  },
  yearRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 10,
  },
  yearBtn: {
    paddingLeft: 12,
    paddingRight: 12,
    paddingTop: 6,
    paddingBottom: 6,
    borderRadius: 14,
    marginRight: 8,
    marginBottom: 6,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 100,
  },
  emptyDesc: {
    textAlign: 'center',
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  center: {
    alignItems: 'center',
  },
  bigYear: {
    fontWeight: 'bold',
    marginTop: 6,
  },
  bold: {
    fontWeight: 'bold',
  },
  subText: {
    marginTop: 6,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  statItem: {
    alignItems: 'flex-start',
    flex: 1,
  },
  statValueRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  statUnit: {
    marginLeft: 3,
    marginBottom: 3,
  },
  hero: {
    borderRadius: 16,
    backgroundColor: '#2b1a5e',
    padding: 18,
    marginBottom: 14,
    overflow: 'hidden',
  },
  heroCircle1: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255, 120, 200, 0.25)',
    top: -70,
    right: -60,
  },
  heroCircle2: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(120, 160, 255, 0.2)',
    bottom: -60,
    left: -40,
  },
  collage: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 14,
  },
  collageItem: {
    width: 66,
    height: 66,
    borderRadius: 10,
    marginRight: 6,
    marginBottom: 6,
  },
  heroStatItem: {
    flex: 1,
  },
  section: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 15,
    marginBottom: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionLine: {
    width: 4,
    height: 16,
    borderRadius: 2,
    marginRight: 8,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 9,
    paddingBottom: 9,
    borderBottomWidth: 1,
  },
  rankIndex: {
    width: 24,
    fontWeight: 'bold',
  },
  rankInfo: {
    flex: 1,
    paddingLeft: 10,
    paddingRight: 8,
  },
  rankStat: {
    alignItems: 'flex-end',
  },
  barChart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 140,
    marginTop: 4,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  barTrack: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bar: {
    width: '62%',
    borderRadius: 2,
    minHeight: 0,
  },
  caption: {
    marginTop: 8,
    textAlign: 'center',
  },
  seasonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  seasonItem: {
    alignItems: 'center',
    flex: 1,
  },
  footprintRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 8,
  },
  footprintValue: {
    flexShrink: 1,
    marginLeft: 10,
    textAlign: 'right',
  },
  footer: {
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 10,
  },
})
