import {useState} from 'react'
import TopBar from '../../Layout/TopBar/TopBar.js'
import AppContainer from '../../Layout/Container/AppContainer.js'
import PodcastsLibrary from './PodcastsLibrary.js'
import PodcastDetail from './PodcastDetail.js'

// Podcasts tab: followed podcasts (with their season packs) and discovery, or the page of one podcast.
function FeedRSSHome() {
  const [podcast, setPodcast] = useState(null)

  return <>
    <TopBar currentModule="RSSFeed"/>
    <AppContainer>
      {
        podcast === null
          ? <PodcastsLibrary onOpen={setPodcast}/>
          : <PodcastDetail podcast={podcast} onBack={() => setPodcast(null)}/>
      }
    </AppContainer>
  </>
}

export default FeedRSSHome
