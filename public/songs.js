"use strict";

// Each syllable owns one pitch (MIDI) and one duration in quarter-note beats.
const opening = [60, 60, 67, 67, 69, 69, 67];
const descending = [65, 65, 64, 64, 62, 62, 60];
const middle = [67, 67, 65, 65, 64, 64, 62];
const evenPhrase = [1, 1, 1, 1, 1, 1, 2];
function phrase(text, pitches, beats = evenPhrase) {
  return [...text].map((label, i) => ({label, midi: pitches[i], beats: beats[i]}));
}
const library = {
  abc: {
    title: "字母歌", english: "The Alphabet Song", key: "C 大调", bpm: 96,
    excerpt: "前两句", cover: "THE ALPHABET SONG",
    phrases: [phrase("ABCDEFG", opening), phrase("HIJKLMN", descending)],
    run: phrase("HIJKLMNOP", [65,65,64,64,62,62,62,62,60], [1,1,1,1,.5,.5,.5,.5,2])
  },
  star: {
    title: "小星星", english: "Twinkle, Twinkle, Little Star", key: "C 大调", bpm: 104,
    excerpt: "六句旋律", cover: "TWINKLE, TWINKLE",
    phrases: [phrase("一闪一闪亮晶晶", opening), phrase("满天都是小星星", descending),
      phrase("挂在天上放光明", middle), phrase("好像许多小眼睛", middle),
      phrase("一闪一闪亮晶晶", opening), phrase("满天都是小星星", descending)]
  },
  moon: {
    title: "月亮代表我的心", english: "The Moon Represents My Heart", key: "C 大调", bpm: 76,
    excerpt: "主歌首句", cover: "THE MOON REPRESENTS MY HEART", pickup: .5,
    phrases: [phrase("你问我爱你有多深", [55,60,64,67,60,59,64,67], [.5,1.5,.5,1.5,.5,1.5,.5,1])]
  }
};
