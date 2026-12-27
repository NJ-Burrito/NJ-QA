# Scavenger detail

## Where to look
- Every outcome of your branches: reject, return, edit, cancel, expiry, empty lists.
- Required fields, limits, formats, dates, long text, both languages if offered.
- Messages: present, correct, on the right field, understandable.
- Outputs: names, values, layout.
- Back and forward, reload, double press, a narrow window.

## Breaking rules on purpose
Write what you expect the system to say, enter ONE believable mistake (a date a day early, one digit short, a missing attachment), everything else valid. Judge, then correct it. No attack strings, no floods.

## A finding
Screen, what you did, what you saw, what you expected and why, one ringed viewport picture per fact. Not defects: fake-looking test data, your own style preference, something already listed as a known bug (mark it `duplicate`).

## A branch
`walked: true` needs the end screen or output in `end`. Otherwise `walked: false` with `why`. `report-check` refuses a missing answer.
