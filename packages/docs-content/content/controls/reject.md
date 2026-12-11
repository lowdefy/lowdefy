# :reject

```
({:reject: string | Error, :cause: any, :status: integer, :body: any}): void
```

The `:reject` control is used to return a user-friendly error to the client when validation fails or business rules are violated.
Unlike [`:throw`](/:throw), which indicates a system error, `:reject` represents an expected failure condition that should be communicated to the user.
The control immediately stops routine execution and returns with a `"reject"` status.
Importantly, `:reject` does not trigger `:catch` blocks in [`:try`](/:try) statements: the reject flows past every enclosing `:try`, so a `:catch` in an outer `:try` never runs either, while `:finally` still runs.
This makes `:reject` ideal for handling validation and business logic errors separately from system errors.
Choose [`:throw`](/:throw) when a step failed and the routine may recover; choose `:reject` when the routine decided the request cannot be fulfilled.

In a [webhook endpoint](/api#webhook-endpoints), `:status` and `:body` set the HTTP answer: the endpoint answers `:status` (an integer from 400 to 499, default 400) with `:body` sent as is. Without `:body`, the body is `{ "error": { "code": "rejected", "message": <the reject message> } }`. A `:reject` in an `InternalApi` endpoint the webhook calls with `CallApi` sets the answer the same way. In a [link endpoint](/api#link-endpoints), `:status` sets the status the link answers with, and `:body` is a build error, since a link answers with no body. On any other endpoint, `:status` and `:body` are a build error.

`:reject` also takes an Error as its message, such as the error a `:catch` caught: `:reject: { _error: true }`. The reject message is then "Something went wrong.", unless the error was a `UserError` or an auth refusal (`AuthenticationError`, `AuthorizationError` or `TwoFactorEnrolmentRequiredError`), whose message is kept. To reject with the caught error's real message, name it: `:reject: { _error: message }`. See [`_error`](/_error).

#### Keys

- `:reject: string | Error`: __Required__ - The error message that will be returned in the response object of the API call result, or an Error whose message to use.
- `:cause: any`: Additional metadata that will be returned with the error message.
- `:status: integer`: In a webhook or link endpoint, or an `InternalApi` endpoint one calls, the HTTP status the endpoint answers with, from 400 to 499. Defaults to 400.
- `:body: any`: In a webhook endpoint, or an `InternalApi` endpoint a webhook calls, the body the webhook answers with, sent as is.

#### Examples

###### Example

```yaml
payloadSchema:
  type: object
  required: [product_id, requested_quantity]
  properties:
    product_id:
      type: string
    requested_quantity:
      type: integer
      minimum: 1
routine:
  - id: check_inventory
    type: MongoDBFindOne
    connectionId: products
    properties:
      query:
        product_id:
          _payload: product_id
  - :if:
      _lt:
        - _step: check_inventory.quantity
        - _payload: requested_quantity
    :then:
      :reject:
        _string.concat:
          - "Insufficient inventory. Only "
          - _step: check_inventory.quantity
          - " items available"
```

###### Answer a webhook with a status

```yaml
- :if:
    _eq:
      - _step: find_ticket
      - null
  :then:
    :reject: Ticket not found.
    :status: 404
    :body:
      error:
        code: not_found
```

###### Reject with Additional Context

```yaml
- :if:
    _not:
      _step: get_user.email_verified
  :then:
    :reject: "Please verify your email before proceeding"
    :cause:
      user_id:
        _step: get_user._id
      email:
        _step: get_user.email
      account_created_at:
        _step: get_user.created_at
```
