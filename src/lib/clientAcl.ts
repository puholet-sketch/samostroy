/** ACL: клиенты / объекты по ролям owner · developer · manager · foreman. */

import type { ClientCard, ClientObject } from './clients'
import type { User } from '../services/types'

export function seesAllClients(user: User | null | undefined): boolean {
  return user?.role === 'owner' || user?.role === 'developer'
}

/** Менеджер видит только своих; owner/developer — всех; прочие с доступом к клиентам — всех. */
export function canViewClient(
  user: User | null | undefined,
  client: ClientCard | null | undefined,
): boolean {
  if (!user || !client) return false
  if (seesAllClients(user)) return true
  if (user.role === 'manager') return client.createdBy === user.id
  return true
}

export function filterClientsForUser(
  clients: ClientCard[],
  user: User | null | undefined,
): ClientCard[] {
  if (!user || seesAllClients(user) || user.role !== 'manager') return clients
  return clients.filter((c) => c.createdBy === user.id)
}

/** Назначать прораба на объект: owner, developer, менеджер-создатель карточки. */
export function canAssignObjectForeman(
  user: User | null | undefined,
  client: ClientCard | null | undefined,
): boolean {
  if (!user || !client) return false
  if (user.role === 'owner' || user.role === 'developer') return true
  if (user.role === 'manager') return client.createdBy === user.id
  return false
}

export function isObjectAssignedToForeman(
  object: ClientObject | null | undefined,
  foremanUserId: string | null | undefined,
): boolean {
  if (!object || !foremanUserId) return false
  return Boolean(object.foremanUserId && object.foremanUserId === foremanUserId)
}

/** Объекты в Контроле для прораба — только с явным назначением на него. */
export function filterObjectsForControl(
  objects: ClientObject[],
  user: User | null | undefined,
): ClientObject[] {
  if (!user || user.role !== 'foreman') return objects
  return objects.filter((o) => o.foremanUserId === user.id)
}

export function clientVisibleInControlForForeman(
  client: ClientCard,
  user: User,
): boolean {
  return client.objects.some((o) => o.foremanUserId === user.id)
}
