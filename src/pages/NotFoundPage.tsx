import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Icon } from '../components/icons'
import { Empty } from '../components/ui'

export default function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <div className="pf-card">
      <Empty
        icon={Icon.info}
        title={t('notFound.title')}
        text={t('notFound.body')}
        action={
          <Link to="/" className="pf-btn pf-btn--primary">
            <Icon.dashboard aria-hidden /> {t('notFound.home')}
          </Link>
        }
      />
    </div>
  )
}
