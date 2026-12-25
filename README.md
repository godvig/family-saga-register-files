# Register files for Släktsagan

[Släktsagan](https://släktsagan.se) searches Riksarkivet's registers of births, marriages and deaths in the browser. This
repository splits those registers into small files that the browser can fetch one at a time, and publishes them with
GitHub Pages at `https://register.xn--slktsagan-w2a.se/` (register.släktsagan.se). The files are made when they are
published. They hold real people and are never in git.

Files instead of a server, because then no server is asked for a name. The browser works out which file a person would be
in, fetches it with everybody else who is in it, and searches in it itself.

Built by [Adam Englund](https://adamenglund.eu/) with AI assistance. The architecture and decisions are the author's.

## What is published

| | Records | Until | Counties |
|---|---|---|---|
| Births | 1,364,485 | 1914 | Blekinge, Halland, Jämtland, Kristianstad, Malmöhus, Västernorrland |
| Marriages | 313,224 | 1929 | Blekinge, Gotland, Jämtland, Kristianstad, Malmöhus, Västernorrland |
| Deaths | 882,902 | 1951 | Blekinge, Gotland, Halland, Jämtland, Kristianstad, Malmöhus, Västernorrland |

The source is Riksarkivet's [register of births, marriages and deaths](https://sok.riksarkivet.se/data-api/nedladdningsbara-datamangder/fodelse-vigsel-och-dodbocker),
CC0, as it was on 19 June 2024. It covers some parishes and some years, and it has mistakes from when the books were copied.

Left out, on purpose:

- causes of death, godparents and notes, in every record,
- in deaths from 1922, and in deaths without a year: the relative that the record names, and the occupation when it
  describes a relation ("daughter of …"),
- records later than the last year in the table. Riksarkivet's file has three such deaths.

## The files

`/1/current.json` says which folder to use, when it was made, and how much is in it. The 1 is the format. The folder is
named after what is in it: the same registers and the same code give the same name, so a file that has been fetched once
can be kept for good. After an update the old folder is gone. If a file can not be fetched, read `current.json` again.

Everything in the folder is text in UTF-8, packed with gzip. The files are sent as they are, without `Content-Encoding`, so
the app unpacks them itself (`DecompressionStream`).

- `register.json.gz`: the `columns` of each register; the `counties`; the `parishes` as [name, code, county, years with
  births, years with marriages, years with deaths]; the `volumes` as [archive reference, volume, start of the image id];
  and `sizes`, the weight in kB of every file below, so that the app can say how much a search will fetch. In `sizes.name`,
  0 means that there is no such file.
- `name/<way>/<n>.gz`: records by the name of a person. The ways are `births-father`, `births-mother`, `marriages-groom`,
  `marriages-bride`, `deaths-own` and `deaths-relative`. `src/names.mjs` turns a name into a key such as `nils|ol+` and the
  key into the number of a file. In the file, the records are under a line with a `#` and the key. A record is under the name
  as written, and under Riksarkivet's normalised spelling if that has another key.
- `names/<way>.gz`: every first name with the surnames that it occurs with, to find one that is spelt nearly the same.
- `parish/<register>/<code>-<year>.gz`: records by parish, in files of 25 years named after the first. The year is 0 for
  records without one, and the code is `none` for records without a parish code.

A record is a row with a tab between the cells, in the order of `columns`:

- `parish` and `volume` are places in the lists of `register.json.gz`, in base 36. The address of the image is
  `https://sok.riksarkivet.se/bildvisning/` with the start of the image id, `_` and `image` in five digits.
- `kind` says what the date is a date of: nothing for the birth, marriage or death itself, `d` baptism, `b` burial, `l`
  banns, `t` betrothal, `?` when the register does not say, `o` for something else, such as a will.
- `…Mod` is the normalised spelling of a name, where it is looked up as something else than the name as written.
- `age` at death is in years, or in months (`3m`) or days (`12d`) for a small child, or it is a date of birth.
- Question marks in a date are Riksarkivet's: `1850-03-??`.

`src/names.mjs` is in the app as well, and both copies are tested against `test/names.json`. If they differ, the app looks
in the wrong file. A change in how names become files is therefore a new format, with a new number in the address.

## Working with it

Needs Node 24.2 or later and the program `unzip`. There are no dependencies to install.

```
npm test              made-up people only
npm run fetch         downloads the registers (167 MB) to data/
npm run build         makes site/ (274 MB) in a minute or two, with 1.5 GB of memory
npm run check -- https://register.xn--slktsagan-w2a.se/      reads a published site the way the app does
```

`source.json` holds what is known of the registers: size, ETag and checksum of each file, the number of records, and how
many per cent of them lack a value, column by column. `fetch` stops if Riksarkivet has another file, and `build` stops if
there are fewer records or if a column has become emptier. `api` is the number of records in Riksarkivet's search API. It is
not used here, but once a month a workflow in [the app's repository](https://github.com/godvig/family-saga) compares it and
the files with what Riksarkivet has, and opens an issue when something differs.

**When Riksarkivet has published something new:** run `npm run fetch -- --new` and `npm run build -- --new`. They print what
has changed and write it to `source.json`. Look at it, write the new numbers from the issue under `api`, bring the table
above up to date, and open a pull request. After it is merged, run the workflow *Publish*.

**Publishing** is started by hand, under Actions → Publish. It fetches, builds, publishes, and checks the site from the
outside, in about six minutes. GitHub stops a deployment that takes more than ten minutes. This one is done in half a minute
(five times with 11,111 files that were all new, on 25 December 2026).
