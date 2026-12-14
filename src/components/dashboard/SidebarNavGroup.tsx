import { useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Icon } from '../ui/Icon'

type SidebarNavGroupItem = {
  label: string
  to: string
  end?: boolean
  /** Regra própria de destaque (ex.: subitem cujo caminho é prefixo de outro). */
  activeWhen?: (pathname: string) => boolean
}

type SidebarNavGroupProps = {
  icon: string
  label: string
  /** Prefixo das rotas do grupo: abre o grupo e o destaca quando a página atual está nele. */
  basePath: string
  items: SidebarNavGroupItem[]
  onNavigate?: () => void
  isCollapsed?: boolean
}

/** Item do menu com subitens (ex.: Engenharia → Solicitações / Consulta de laudo). */
export function SidebarNavGroup({
  icon,
  label,
  basePath,
  items,
  onNavigate,
  isCollapsed = false,
}: SidebarNavGroupProps) {
  const { pathname } = useLocation()
  const isInGroup = pathname === basePath || pathname.startsWith(`${basePath}/`)
  const [isOpen, setIsOpen] = useState(isInGroup)
  const expanded = isOpen || isInGroup

  // Menu minimizado: só o ícone, levando ao primeiro subitem.
  if (isCollapsed) {
    return (
      <NavLink
        to={items[0]?.to ?? basePath}
        onClick={onNavigate}
        title={label}
        className={`relative flex h-11 w-full items-center justify-center rounded-lg px-0 text-label-md font-semibold transition-colors ${
          isInGroup
            ? 'bg-primary-container text-on-primary-container'
            : 'text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <Icon name={icon} size={20} />
      </NavLink>
    )
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        aria-expanded={expanded}
        className={`flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-label-md font-semibold transition-colors ${
          isInGroup ? 'text-on-surface' : 'text-on-surface-variant'
        } hover:bg-surface-container-high`}
      >
        <Icon name={icon} size={20} />
        <span className="flex-1">{label}</span>
        <Icon name={expanded ? 'expand_less' : 'expand_more'} size={20} />
      </button>

      {expanded ? (
        <div className="mt-1 flex flex-col gap-1 pl-8">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-left text-label-md font-semibold transition-colors ${
                  (item.activeWhen ? item.activeWhen(pathname) : isActive)
                    ? 'bg-primary-container text-on-primary-container'
                    : 'text-on-surface-variant hover:bg-surface-container-high'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      ) : null}
    </div>
  )
}
