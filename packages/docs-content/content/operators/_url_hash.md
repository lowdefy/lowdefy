# _url_hash

```
(key: string): any
(all: boolean): any
(arguments: {
  all?: boolean,
  key?: string,
  default?: any,
}): any
```

The `_url_hash` operator gets a value from the [fragment](https://en.wikipedia.org/wiki/URI_fragment) of the page URL, the part after the `#`, parsed as a query string. It takes the same arguments as [`_url_query`](/_url_query), and parses values the same way: a URL ending `#token=abc123&step=2` gives `{ token: "abc123", step: 2 }`.

A browser never sends the fragment to the server, so a value in it stays out of the server's request logs, a host's firewall logs and `Referer` headers. The [magic-link landing page](/auth-configuration#the-magic-link-landing-page) uses this: the sign-in email carries the token in the fragment, and the page reads it with `_url_hash: token`. The fragment is still visible to the person and to scripts on the page, and stays in browser history, so do not put anything in it you would not show the person.

`_url_hash` reads the address bar each time it is evaluated, so it sees the URL as it is now, not as the page opened. When an action changes the URL (as [`MagicLinkVerify`](/MagicLinkVerify) clears the token before it posts), a block property that reads the fragment changes with it on the next render. To act on what the URL carried when the page was shown, read it in the page's `onMount` and keep it in state. `onMount` runs each time the page is shown, but `onInit` runs only the first time: the app keeps a page's state between visits, so on a page it links back to with a different fragment, a value read in `onInit` keeps the first visit's. The magic-link landing page can use `onInit`, since it always opens from an email link, with a full page load.

As with `_url_query`, a key named `__proto__`, `constructor`, `prototype`, `__defineGetter__`, `__defineSetter__`, `__lookupGetter__` or `__lookupSetter__` is skipped, and a value that cannot be deserialized is kept as the raw string.

#### Arguments

###### string
If the `_url_hash` operator is called with a string argument, the value of the key in the fragment is returned. If the value is not found, `null` is returned. Dot notation and [block list indexes](/lists) are supported, as for [`_url_query`](/_url_query).

###### boolean
If the `_url_hash` operator is called with boolean argument `true`, the whole fragment is returned as an object.

###### object
  - `all: boolean`: If `all` is set to `true`, the whole fragment is returned as an object. One of `all` or `key` are required.
  - `key: string`: The value of the key in the fragment is returned. If the value is not found, `null`, or the specified default value is returned. Dot notation and [block list indexes](/lists) are supported. One of `all` or `key` are required.
  - `default: any`: A value to return if the `key` is not found in the fragment. By default, `null` is returned if a value is not found.

#### Examples

###### Get the value of `token` from the fragment:
```yaml
_url_hash: token
```
```yaml
_url_hash:
  key: token
```
Returns: `"abc123"` on a URL ending `#token=abc123`.

###### Show a button only when the link carried a token:
The page reads the token once, when it opens. `MagicLinkVerify` clears it from the URL before it posts, so a `visible` that read `_url_hash` directly would hide the button mid sign-in.
```yaml
id: magic-link
type: Box
events:
  onInit:
    - id: read_link_token
      type: SetState
      params:
        link_has_token:
          _boolean:
            _url_hash: token
blocks:
  - id: verify_button
    type: Button
    visible:
      _state: link_has_token
    properties:
      title: Sign in
    events:
      onClick:
        - id: verify
          type: MagicLinkVerify
```

###### Get the whole fragment:
```yaml
_url_hash: true
```
Returns: The fragment parsed as an object.

###### Return a default value if the value is not found:
```yaml
_url_hash:
  key: step
  default: 1
```
Returns: The value of `step`, or `1`.
