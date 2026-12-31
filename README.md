# HERCYBER HUNT

A threat modeling and threat hunting portal by HERCYBER WORLD. Created by Simran Karki.

Open the website and enter a target, public or private. You see its attack surface, today's threats for its versions, and hunts mapped to MITRE ATT&CK with Sigma rules. Then you save a hunt plan and a report as PDF.

- Nothing to install, and no account. The portal runs in your browser and saves only there.
- For a public target it asks public services (Google DNS, RDAP, certificate logs, Shodan InternetDB, Cloudflare's malware filter, the IPsum blocklists, FIRST EPSS, CVE records, endoflife.date and the CISA list). It never contacts the target itself.
- A private target is described by you, or by a read-only script that you run. Its name and details are not sent anywhere, unless you connect your own AI service and ask it a question.
- Without a SIEM you can hunt in one log file. The file stays in your browser.
- There is no sample data.

Assess only systems that you own or have written permission to assess.

This repository holds the built website only. Copyright (c) 2026 HERCYBER WORLD, all rights reserved. Parts made by others keep their own licenses: see [NOTICE.md](NOTICE.md).
