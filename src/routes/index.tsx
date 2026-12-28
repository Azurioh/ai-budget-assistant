import { createFileRoute, redirect } from '@tanstack/react-router'

/** Preserves dashboard bookmarks when moving the account view to /comptes. */
export const Route = createFileRoute('/')({
  beforeLoad: ({ location }) => {
    throw redirect({ href: `/comptes${location.searchStr}` })
  },
})
