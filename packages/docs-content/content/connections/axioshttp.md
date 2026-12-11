# AxiosHttp

The `AxiosHttp` connection is used to connect to APIs and web servers using HTTP or HTTPS.

It uses the [axios](https://github.com/axios/axios) library.

Most properties can be set on both connections and requests. The properties will be merged, with the request properties overwriting connection properties. This allows properties like authentication headers and the baseURL to be set on the connection, with request specific properties like the request. The properties that decide where the server may connect (`allowInternalAddresses`, `allowedHosts`, `allowAbsoluteUrls`, `proxy`, `socketPath`, `httpVersion`, `httpAgentOptions` and `httpsAgentOptions`) can only be set on the connection, since request properties can be filled from the client payload.

>Secrets like authentication headers and API keys should be stored using the [`_secret`](_secret) operator.

## Internal addresses

By default, `AxiosHttp` only connects to public addresses. A request to localhost, a private network (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), a link-local address such as the cloud metadata endpoint `169.254.169.254`, or another address that is not public, fails. A hostname is checked by the address it resolves to, and every redirect is checked too.

This matters when a request takes its URL, or part of it, from the payload. Without the check, a user could point the request at a service the server can reach but the internet cannot, such as a database admin page or the cloud metadata endpoint, which hands out the server's cloud credentials.

To call a service on the same machine or network, such as an API on localhost, a Docker Compose service name or an API on a private network, set `allowInternalAddresses: true` on the connection:

```yaml
connections:
  - id: orders_service
    type: AxiosHttp
    properties:
      baseURL: http://orders-service:8080
      allowInternalAddresses: true
```

Without `allowInternalAddresses`, the server connects directly: the `HTTP_PROXY` and `HTTPS_PROXY` environment variables are ignored, and `proxy`, `socketPath` and `httpVersion: 2` fail, since the server cannot check where they connect.

To limit a connection to known hosts, list them in `allowedHosts`. A request to any other host, or a redirect to one, fails. `allowedHosts` applies alongside the address check: an internal host must be listed and the connection must set `allowInternalAddresses: true`.

```yaml
connections:
  - id: partner_api
    type: AxiosHttp
    properties:
      baseURL: https://api.partner.com
      allowedHosts:
        - api.partner.com
```

## Connections

Connection types:
  - AxiosHttp

## Requests

Request types:
  - AxiosHttp

A URL, header or body built from `_payload` is covered only by the request's [`payloadSchema`](/connections-and-requests#payload-safety): the refusal of payload keys that start with `$` protects MongoDB queries, not URLs. Give a value spliced into a `url` a `pattern` that allows one path segment, so it cannot add `../`, `?` or `#`, and never build the host from the payload.

### AxiosHttp

#### Properties

- `url: string`: The server URL that will be used for the request.
- `method: enum`: Default: `'get'` - The request method to be used when making the request. Options are:
  - `'get'`
  - `'delete'`
  - `'head'`
  - `'options'`
  - `'post'`
  - `'put'`
  - `'patch'`
- `baseURL: string`: `baseURL` will be prepended to `url` unless `url` is absolute. It can be convenient to set `baseURL` for an axios connection to pass relative URLs to requests or mutations using that connection.
- `headers: object`: An object with custom headers to be sent sent with the request. The object keys should be header names, and the values should be the string header values.
- `params: object`: An object with URL parameters to be sent with the request.
- `data: string | object | array`: The data to be sent as the request body. Only applicable for request methods `'put'`, `'post'`, and `'patch'`. Can be an object, array or a string in the format `'Country=Brasil&City=Belo Horizonte'`.
- `auth: object`: Indicates that HTTP Basic authorization should be used, and supplies credentials. This will set an `Authorization` header, overwriting any existing `Authorization` custom headers you have set using `headers`. Only HTTP Basic auth is configurable through this parameter, for Bearer tokens and such, use `Authorization` custom headers instead. The `auth` object should have the following fields:
  - `username: string`
  - `password: string`
- `allowInternalAddresses: boolean`: Default: `false` - Connection only. Allow requests to addresses that are not public, such as localhost, private networks and the cloud metadata endpoint. Also needed for `proxy`, `socketPath` and `httpVersion: 2`. See [Internal addresses](#internal-addresses).
- `allowedHosts: string[]`: Connection only. The hostnames requests may connect to, matched exactly and ignoring case (no wildcards or ports). A request to any other host, or a redirect to one, fails.
- `httpAgentOptions: object`: Connection only. Options to pass to the Node.js [`http.Agent`](https://nodejs.org/api/http.html#http_class_http_agent) class.
- `httpsAgentOptions: object`: Connection only. Options to pass to the Node.js [`https.Agent`](https://nodejs.org/api/http.html#http_class_http_agent) class.
- `maxContentLength: number`: Defines the max size of the http response content allowed in bytes.
- `maxRedirects: number`: Defines the maximum number of redirects to follow. If set to 0, no redirects will be followed.
- `proxy: object`: Connection only, and needs `allowInternalAddresses: true`. Defines the hostname and port of the proxy server. The `proxy` object should have the following fields:
  - `host: string`: Host IP address (eg. `'127.0.0.1'`).
  - `port: number`: Port number.
  - `auth: object`: Object with username and password.
- `socketPath: string`: Connection only, and needs `allowInternalAddresses: true`. A Unix socket to send requests to instead of a host.
- `responseType: enum`: Default: `'json'` - The type of data that the server will respond with. Options are:
  - `'document'`
  - `'json'`
  - `'text'`
- `responseEncoding: string`: Default: `'utf8'` - Indicates encoding to use for decoding responses.
- `timeout: number`: Default: `0` (no timeout) - The number of milliseconds before the request times out. If the request takes longer than `timeout`, the request will be aborted. Set to `0` for no timeout.
- `transformRequest: function`: A function to transform the request data before it is sent. Receives `data` and `headers` as arguments and should return the data to be sent.
- `transformResponse: function`: A function to transform the received data. Receives `data` as an argument and should return the transformed data.
- `validateStatus: function`: A function to validate whether the response should complete successfully given a status code. Receives `status` as an argument and should `true` if the status code is valid.


#### Examples

Properties for a AxiosHttp can be set on either the connection, the request, or both. However, both a connection and request need to be defined.

###### A basic full example requesting data from https://jsonplaceholder.typicode.com

```yaml
lowdefy: 8.0.0
name: Lowdefy starter
connections:
  - id: my_api
    type: AxiosHttp
    properties:
      baseURL: https://jsonplaceholder.typicode.com
pages:
  - id: welcome
    type: PageHeaderMenu
    requests:
      - id: get_posts
        type: AxiosHttp
        connectionId: my_api
        properties:
          url: /posts
    events:
      onInit:
        - id: fetch_get_posts
          type: Request
          params: get_posts
    blocks:
      - id: rest_data
        type: Markdown
        properties:
          content:
            _string.concat:
              - |
                ```yaml
              - _custom_yaml_stringify:
                  - _request: get_posts
              - |
                ```
```

###### Using the connection to set baseURL and authorization, and handle specific requests as requests.
```yaml
connections:
  - id: app_api
    type: AxiosHttp
    properties:
      baseURL: app.com/api
      auth:
        username: api_user
        password:
          _secret: API_PASSWORD
# ...
requests:
  - id: get_orders
    type: AxiosHttp
    connectionId: app_api
    properties:
      url: /orders
  - id: update_order
    type: AxiosHttp
    connectionId: app_api
    payload:
      order_id:
        _state: order_id
      data:
        _state: true
    payloadSchema:
      type: object
      required: [order_id]
      properties:
        order_id:
          type: string
          pattern: '^[A-Za-z0-9-]+$' # one path segment: no /, ? or #
        data:
          type: object
    properties:
      url:
        _nunjucks:
          template: /orders/{{ order_id }}
          on:
            order_id:
              _payload: order_id
      method: post
      data:
        _payload: data
```


###### Setting properties on only the connection:
```yaml
connections:
  - id: get_count
    type: AxiosHttp
    properties:
      url: myapp.com/api/count
      headers:
        X-Api-Key:
          _secret: API_KEY
# ...
requests:
  - id: get_count
    type: AxiosHttp
    connectionId: get_count
```

###### Setting properties on only the request, and using a generic connection:
```yaml
connections:
  - id: axios
    type: AxiosHttp
# ...
requests:
  - id: get_api_1
    type: AxiosHttp
    connectionId: axios
    properties:
      url: app1.com/api/things
  - id: post_to_api_2
    type: AxiosHttp
    connectionId: axios
    payload:
      data:
        _state: true
    properties:
      url: api.otherapp.org/other/thing
      method: post
      data:
        _payload: data
```
