import { Song, difficultyName, difficultyColorList } from '@/types/Song'
import { Band } from '@/types/Band'
import * as BestdoriPreview from '@/components/BestdoriPreview.cjs'
import { mirrorChart } from '@/components/previewChart'
import { getServerByPriority, Server } from '@/types/Server'
import { globalDefaultServer } from '@/config'

export async function drawSongChart(songId: number, difficultyId: number, displayedServerList: Server[] = globalDefaultServer, compress: boolean, mirror: boolean): Promise<Array<Buffer | string>> {
    const song = new Song(songId)
    if (!song.isExist) {
        return ['歌曲不存在']
    }
    await song.initFull()
    if (!song.difficulty[difficultyId]) {
        return ['难度不存在']
    }
    const server = getServerByPriority(song.publishedAt, displayedServerList)
    const band = new Band(song.bandId)
    const chart = await song.getSongChart(difficultyId)
    if (!Array.isArray(chart) || !chart.length) return ['谱面数据不可用']

    const buffer = await BestdoriPreview.DrawPreview({
        id: song.songId,
        title: song.musicTitle[server] || song.musicTitle.find(Boolean),
        artist: band.bandName?.[server] || band.bandName?.find(Boolean),
        length: song.length,
        level: song.difficulty[difficultyId].playLevel,
        diff: difficultyName[difficultyId],
        accent: difficultyColorList[difficultyId],
        cover: song.getSongJacketImageURL(displayedServerList),
        mirror,
        compress,
    }, mirror ? mirrorChart(chart) : chart)

    return [buffer]
}
