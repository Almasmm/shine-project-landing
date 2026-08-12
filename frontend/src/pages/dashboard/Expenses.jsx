import TransactionsPage from './TransactionsPage'

export default function Expenses() {
  return (
    <TransactionsPage
      type="expense"
      title="Расходы"
      subtitle="Операционные и прочие расходы за выбранный период"
    />
  )
}
