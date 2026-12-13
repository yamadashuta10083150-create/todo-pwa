import { QueryClient } from '@tanstack/react-query'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'

export const PERSIST_KEY = 'rq-cache'
const WEEK = 7 * 24 * 3600 * 1000

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 10_000, gcTime: WEEK },
  },
})

export const persister = createSyncStoragePersister({ storage: window.localStorage, key: PERSIST_KEY })
export const persistOptions = {
  persister,
  maxAge: WEEK,
  buster: 'v1', // キャッシュの形が変わったら更新して破棄する
  dehydrateOptions: { shouldDehydrateQuery: (q) => q.queryKey[0] === 'todos' && q.state.status === 'success' },
}
