const
  storiesClassification = (stories) => {
  return Object.values(
    stories.reduce(
      (acc, story) => {
        // the podcast (series) first: "Merci Rémi !" rather than its publisher, which gathered several podcasts and
        // showed twice when the publisher name was written in two slightly different ways
        const key = String(story.series || story.category || story.uuid || story.title).normalize('NFC').replace(/\s+/g, ' ').trim()
        if (acc[key] === undefined) {
          return {
            ...acc,
            [key]: {
              tableGroup: key,
              tableChildren: [story]
            }
          }
        }
        acc[key].tableChildren = [...acc[key].tableChildren, story]
        return acc
      },
      {}
    )
  ).reduce(
    (acc, category) => {
      if (category.tableChildren.length < 2) {
        return [...acc, ...category.tableChildren]
      } else {
        category.tableChildren.forEach((v) => v.cellSubtitle = '')
        return [...acc, category]
      }
    },
    []
  )
}

export { storiesClassification }
