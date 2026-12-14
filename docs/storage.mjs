// Both Onyx releases use the same contracts. Keep older drafts available on upgrade.
export function restorePreviewStorage(storage, key, version, hasPending) {
  if (version !== 'onyx-v2' || storage.getItem(key + '/preview-imported') === '1') return
  const previousKey = key.replace('onyx-v2', 'onyx-v2-wallet-qa')
  const previous = storage.getItem(previousKey)
  const current = storage.getItem(key)
  if (previous !== null && current === null) {
    storage.setItem(key, previous)
  } else if (previous !== null && current !== previous && hasPending(JSON.parse(previous))) {
    // Retain both records if two versions were used on the same origin.
    if (hasPending(JSON.parse(current))) {
      const error = Error('Both versions have saved transactions. Verify those transactions with the operator before signing again.')
      error.name = 'PendingStorageConflict'
      throw error
    }
    storage.setItem(key + (key.endsWith('/funder') ? '/archive/before-preview-recovery' : '/before-preview-recovery'), current)
    storage.setItem(key, previous)
  } else if (previous !== null && current !== previous && key.endsWith('/funder')) {
    storage.setItem(key + '/archive/preview-draft', previous)
  }
  for (const archive of Object.keys(storage).filter(item => item.startsWith(previousKey + '/archive/'))) {
    const target = key + archive.slice(previousKey.length)
    if (storage.getItem(target) === null) storage.setItem(target, storage.getItem(archive))
  }
  // Mark the import only after all writes succeed, so old pending actions are never imported twice.
  storage.setItem(key + '/preview-imported', '1')
}
