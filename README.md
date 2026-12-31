# HERCYBER HUNT

A threat modeling and threat hunting portal by HERCYBER WORLD. Created by Simran Karki.

Open the website and enter a link, domain or IP address. You see malware and phishing reports, open ports, known flaws, a threat model mapped to MITRE ATT&CK, and things to hunt, for that target only.

- Nothing to install, and no account. The portal runs in your browser and saves only there.
- It asks public services about the target (Google DNS, RDAP, certificate logs, Shodan InternetDB, Cloudflare's malware filter, the IPsum blocklists, FIRST EPSS and the CISA list). It never contacts the target itself.
- The Threat Intelligence page reads the CISA list and IPsum live. There is no sample data.

Assess only systems that you own or have written permission to assess.

This repository holds the built website only. Copyright (c) 2026 HERCYBER WORLD, all rights reserved. Parts made by others keep their own licenses: see [NOTICE.md](NOTICE.md).
