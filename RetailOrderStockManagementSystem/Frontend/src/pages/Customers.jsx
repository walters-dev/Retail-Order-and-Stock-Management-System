import { useEffect, useState } from 'react'
import './Customers.css'
import { useAuth } from '../auth/authContext.jsx'
// const TOKEN_KEY = "token"
const blankCustomer = {
  fullName: '',
  mobileNumber: '',
  email: '',
  isActive: true,
}
const TOKEN_KEY = "token";
export default function Customers() {
  const { token } = useAuth()

  const [customers, setCustomers] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [hasNextPage, setHasNextPage] = useState(false)
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [formError, setFormError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [refreshVersion, setRefreshVersion] = useState(0)
  /* isSaving tracks a contact-details save. 
  isDeactivating tracks a status change. 
  isBusy becomes true when either operation is running, 
  using the same || operator as C#. */
  const [isSaving, setIsSaving] = useState(false)
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)
  const isBusy = isSaving || isUpdatingStatus
  const isSearching = searchText.trim() !== searchQuery
  const isFetching = isLoading || isSearching

  useEffect(() => {
    const nextSearch = searchText.trim()
    if (nextSearch === searchQuery) return

    const timer = setTimeout(() => {
      setSearchQuery(nextSearch)
      setPage(1)
    }, 300)

    return () => clearTimeout(timer)
  }, [searchText, searchQuery])

  // Load customers when this component appears. Cancel the request during cleanup.
  useEffect(() => {
    const controller = new AbortController()
    console.log(token);
    async function loadCustomers() {
      try {
        setIsLoading(true)
        setLoadError('')

        if (!token) {
          throw new Error('Please log in to view customers.')
        }

        const requestOptions = {
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }

        const search = encodeURIComponent(searchQuery)

        const response = await fetch(
          `http://localhost:5162/api/customers?page=${page}&pageSize=${pageSize}&search=${search}`,
          requestOptions
        )
        if (!response.ok) {
          throw new Error(`Customer request failed (${response.status})`)
        }

        const data = await response.json()

        const nextResponse = await fetch(
          `http://localhost:5162/api/customers?page=${page + 1}&pageSize=${pageSize}&search=${search}`,
          requestOptions
        )

        if (!nextResponse.ok) {
          throw new Error(`Customer request failed (${nextResponse.status})`)
        }

        const nextCustomers = await nextResponse.json()

        if (controller.signal.aborted) return

        if (data.length === 0 && page > 1) {
          setPage((current) => Math.max(1, current - 1))
          return
        }

        setHasNextPage(nextCustomers.length > 0)

        setCustomers(
          data.map((customer) => ({
            ...customer,
            id: customer.customerId,
          }))
        )
      } catch (error) {
        if (controller.signal.aborted) return

        console.error(error)
        setLoadError(error.message)
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      }
    }

    loadCustomers()
    return () => controller.abort()
  }, [page, pageSize, token, searchQuery, refreshVersion])

  // const searchTerm = searchText.trim().toLowerCase()
  // const matchingCustomers = customers.filter((customer) =>
  //   customer.fullName.toLowerCase().includes(searchTerm)
  //)

  function openForm(customer) {
    setSelectedCustomer(customer)
    setFormError('')
  }

  // Send new customers with POST and existing customer changes with PUT.
  async function handleSave(event) {
    event.preventDefault()

    if (isBusy) return /* This prevents a save from starting while deactivation is running.*/

    const formData = new FormData(event.currentTarget)
    const customerId = selectedCustomer.id
    const isEditing = customerId !== undefined

    const request = {
      fullName: formData.get('fullName').trim(),
      mobileNumber: formData.get('mobileNumber').trim(),
      email: formData.get('email').trim() || null,
    }

    setFormError('')

    if (!request.fullName || !request.mobileNumber) {
      setFormError('Enter a full name and mobile number.')
      return
    }

    if (isEditing) {
      request.loyaltyCustomer = formData.has('loyaltyCustomer')
    }

    const url = isEditing
      ? `/api/customers/${customerId}`
      : '/api/customers'

    setIsSaving(true)
    try {
      const response = await fetch(url, {
        method: isEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': (`Bearer ${token}`)
        },
        body: JSON.stringify(request),
      })





      if (!response.ok) {
        const problem = await response.json().catch(() => null)
        const validationErrors = Object.values(problem?.errors ?? {}).flat()

        setFormError(
          validationErrors.join(' ') ||
          problem?.message ||
          'Customer could not be saved. Please try again.'
        )

        return
      }

      // setSelectedCustomer(null)
      // setRefreshVersion((current) => current + 1)
    } catch (error) {
      console.error(error)
      setFormError('Unable to save the customer. Please try again.')
    } finally {
      setIsSaving(false)
    }
  }

  async function handleStatusChange() {
    if (isBusy) return

    const customerId = selectedCustomer.id
    const nextIsActive = !selectedCustomer.isActive

    setFormError('')
    setIsUpdatingStatus(true)

    try {
      const response = await fetch(
        `/api/customers/${customerId}/isActive?isActive=${nextIsActive}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': (`Bearer ${token}`)
          },
        }
      )

      if (!response.ok) {
        setFormError('Customer status could not be updated. Please try again.')
        return
      }

      setCustomers((currentCustomers) =>
        currentCustomers.map((customer) =>
          customer.id === customerId
            ? { ...customer, isActive: nextIsActive }
            : customer
        )
      )

      setSelectedCustomer((currentCustomer) => ({
        ...currentCustomer,
        isActive: nextIsActive,
      }))
    } catch (error) {
      console.error(error)
      setFormError('Unable to update customer status. Please try again.')
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  // These checks belong inside Customers, before its main page return.
  // if (isLoading) {
  //   return (
  //     <main>
  //       <h1>Customers</h1>
  //       <p role="status">Loading customers…</p>
  //     </main>
  //   )
  // }

  // if (loadError) {
  //   return (
  //     <main>
  //       <h1>Customers</h1>
  //       <p role="alert">{loadError}</p>
  //     </main>
  //   )
  // }

  return (
    <main>
      <h1>Customers</h1>

      <div className="customers-layout">
        <section className="customers-list">
          <label htmlFor="customer-search">Search by name</label>
          <input
            id="customer-search"
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            disabled={isBusy}
          />
          <button
            type="button"
            onClick={() => openForm(blankCustomer)}
            disabled={isBusy}
          >
            + Add Customer
          </button>


          <table>
            {isFetching && (
              <p role="status">Loading customers…</p>
            )}

            {!isFetching && loadError && (
              <p role="alert">{loadError}</p>
            )}

            <table aria-busy={isFetching}></table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Mobile</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>

            <tbody>
              {!isFetching && !loadError && customers.length === 0 && (
                <tr>
                  <td colSpan={4}>
                    {searchQuery
                      ? 'No customers match your search.'
                      : 'No customers yet. Select + Add Customer to create one.'}
                  </td>
                </tr>
              )}

              {!isFetching && !loadError && customers.map((customer) => (
                <tr key={customer.id}>
                  <td>{customer.fullName}</td>
                  <td>{customer.mobileNumber}</td>
                  <td>
                    <span
                      className={customer.isActive ? 'status-active' : 'status-inactive'}
                    >
                      {customer.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => openForm(customer)}
                      disabled={isBusy}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pagination-controls">
            <label>
              Rows per page:{' '}
              <select
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value))
                  setPage(1)
                }}
                disabled={isBusy || isFetching}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </label>

            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page === 1 || isBusy || isFetching}
            >
              Previous
            </button>

            <span aria-live="polite">Page {page}</span>

            <button
              type="button"
              onClick={() => setPage((current) => current + 1)}
              disabled={!hasNextPage || isBusy || isFetching}
            >
              Next
            </button>
          </div>
        </section>

        {selectedCustomer && (
          <section className="customer-editor">
            <h2>{selectedCustomer.id ? 'Edit Customer' : 'Add Customer'}</h2>

            <form
              /*aria-busy tells screen readers that the form is processing an action.*/
              key={selectedCustomer.id ?? 'new'}
              onSubmit={handleSave}
              aria-busy={isBusy}
            >
              <label>
                Full name
                <input
                  name="fullName"
                  defaultValue={selectedCustomer.fullName}
                  required
                  disabled={isBusy}
                />
              </label>

              <label>
                Mobile number
                <input
                  name="mobileNumber"
                  type="tel"
                  defaultValue={selectedCustomer.mobileNumber}
                  required
                  disabled={isBusy}
                />
              </label>

              <label>
                Email (optional)
                <input
                  name="email"
                  type="email"
                  defaultValue={selectedCustomer.email ?? ''}
                  disabled={isBusy}
                />
              </label>

              {selectedCustomer.id && (
                <label>
                  <input
                    name="loyaltyCustomer"
                    type="checkbox"
                    defaultChecked={selectedCustomer.loyaltyCustomer}
                    disabled={isBusy}
                  />
                  Loyalty customer
                </label>
              )}

              {formError && <p role="alert">{formError}</p>}

              <div>
                {selectedCustomer.id && (
                  <button
                    type="button"
                    onClick={handleStatusChange}
                    disabled={isBusy}
                  >
                    {isUpdatingStatus
                      ? 'Updating status…'
                      : selectedCustomer.isActive
                        ? 'Deactivate customer'
                        : 'Reactivate customer'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedCustomer(null)}
                  disabled={isBusy}
                >
                  Cancel
                </button>

                <button type="submit" disabled={isBusy}>
                  {isSaving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </main>
  )
}

