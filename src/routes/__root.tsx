import type { ReactNode } from 'react'
import { createRootRoute, HeadContent, lazyRouteComponent, Scripts } from '@tanstack/react-router'
import stylesheet from '@/styles.css?url'

const APP_TITLE = 'Assistant budget'

/** Defines the HTML document shared by the application routes. */
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: APP_TITLE },
    ],
    links: [
      { rel: 'stylesheet', href: stylesheet },
      { rel: 'icon', href: 'data:,' },
    ],
  }),
  component: lazyRouteComponent(() => import('@/features/budget/presentation/budget-navigation'), 'BudgetNavigation'),
  shellComponent: RootDocument,
})

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fr">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
