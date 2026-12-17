import assert from 'node:assert/strict'
import { buildTrackSearchQuery } from '../src/utils/trackSearchQuery.js'
assert.equal(buildTrackSearchQuery({youtubeVideoId:'x', sourceChannelTitle:'the archival.', artist:'the archival.', title:'Reservoir Dogs - Love Like That (Potatoes Dub Mix) | B | Vinyl Rip'}), 'Reservoir Dogs - Love Like That (Potatoes Dub Mix)')
assert.equal(buildTrackSearchQuery({youtubeVideoId:'x', sourceChannelTitle:'Artist - Topic', title:'Release title'}), 'Artist - Release title')
assert.equal(buildTrackSearchQuery({youtubeVideoId:'x', sourceChannelTitle:'Artist - Topic', title:'Artist - Release title'}), 'Artist - Release title')
assert.equal(buildTrackSearchQuery({artist:'Demo Artist',title:'Demo Track'}), 'Demo Artist - Demo Track')
console.log('Track search queries passed.')
