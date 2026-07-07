import { Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/shared/EmptyState'
import { Button } from '@/components/ui/button'

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md items-center px-6">
      <EmptyState
        icon={Wallet}
        title="This page wandered off budget"
        description="The page you're looking for doesn't exist — but your daily safe spend is right where you left it."
        action={
          <Link to="/">
            <Button>Back to Today</Button>
          </Link>
        }
        className="w-full"
      />
    </div>
  )
}
