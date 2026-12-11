// Support users: the open organization's accounts — add admins and anyone below, change roles and where people work, reset passwords.
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/auth'
import { UserManager } from '../components/UserManager'
import { PageHeader } from '../components/ui'
import { api } from '../lib/api'

export default function SupportUsersPage() {
  const { t } = useTranslation()
  const { org } = useAuth()
  return (
    <>
      <PageHeader eyebrow={`${t('roles.SUPPORT')} · ${org?.name ?? ''}`} title={t('support.usersTitle')} description={t('support.usersHelp')} />
      <UserManager client={api} queryKey={['support-users', org?.id]} title={t('settings.users')} subtitle={t('settings.roleHelp')} />
    </>
  )
}
