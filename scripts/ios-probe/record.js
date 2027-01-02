// Sends what the field holds after typing to the counter on the same computer.
var got = String(maestro.copiedText)
output.bad = got !== WANT
http.post('http://127.0.0.1:9911/', { body: FIELD + '\t' + WANT + '\t' + got })
