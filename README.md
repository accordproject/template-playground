<h1 align="center">Accord Project Template Playground</h1>
<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/accordproject/template-playground" alt="GitHub license"></a>
  <a href="https://www.accordproject.org/">
    <img src="https://img.shields.io/badge/powered%20by-accord%20project-19C6C8.svg" alt="Accord Project" />
  </a>
</p>

This repository hosts the Accord Project Template-Playground. Templates are resourced using the [Template-Engine](https://github.com/accordproject/template-engine), rich-text templates are defined in TemplateMark (either as markdown files, or JSON documents) and are then merged with JSON data to produce output documents.

## Accord Project Playground

**Project Overview**

The Accord Project Template-Playground is a web-based platform designed to empower developers of all backgrounds to learn and experiment with Accord Project functionalities in a user-friendly and interactive environment. It is a Web playground for Accord Project templates:

1. TemplateMark for the natural language text.
2. [Concerto](https://docs.accordproject.org/docs/model-concerto.html) for the data model.
3. TypeScript for logic within the templates.
4. [Markdown-Transform](https://github.com/accordproject/markdown-transform) to transform the output to HTML, PDF etc.
5. [Template-Engine](https://github.com/accordproject/template-engine) to convert TemplateMark + JSON data to AgreementMark.
   This playground aims to bridge the gap between static documentation and active learning by providing:

**Interactive Template Samples** Users can directly edit, test and share template samples and see the corresponding output in a live preview environment, fostering a hands-on learning experience.

**Interactive Features:**

- Live template testing and editing with syntax highlighting and error checking.
- Real-time preview of code execution results.
- Share your edited templates with other users through generated shareable links.
- A newly introduced learning pathway allows users to engage in guided learning experiences. Users can explore creating, navigating, and using templates through structured modules.
- Built-in AI Assistant supporting multiple LLM providers (OpenAI, Anthropic, Google Gemini, Groq, Mistral, and OpenRouter) to help write and iterate on templates.
- Step-based Design v2 playground flow guiding users from template selection through text, data, logic, simulation, and deployment.
**Getting Involved**

The Accord Project Playground is an open-source project, welcoming contributions from the developer community. Here are some ways to participate:

- **Feature Implementation:** Help build core functionalities like interactive code editing, live preview, and integrated learning resources.
- **Learning Module Development:** Create interactive modules to showcase specific Accord Project functionalities.
- **Functionality Enhancements:** Improve existing features based on user feedback and project needs.
- **Documentation and Tutorials:** Contribute to comprehensive documentation and tutorials that guide users through the platform effectively.

## Local Development

**Prerequisites:** Node.js >= 22 and npm >= 10, as required by the Accord Project
dependencies (`@accordproject/template-engine` 5.x, `@accordproject/cicero-core` 3.x,
`@accordproject/concerto-*` 5.x and `@accordproject/markdown-*` 2.x).

```bash
npm install          # install dependencies
npm run dev          # start the dev server (http://localhost:5173)
npm run preview      # preview the production build locally
npm run lint         # run ESLint with zero-warning enforcement
npm run test:unit    # unit tests (vitest)
npm run test:scripts # Node script tests
npm run test:e2e     # browser end-to-end tests (Playwright)
npm run test:e2e:ui  # Playwright interactive UI mode
npm run build        # type-check + production build
```

The playground runs the [Template-Engine](https://github.com/accordproject/template-engine)
**in the browser** — TemplateMark templates (including their TypeScript logic) are type-checked,
compiled, and evaluated client-side to produce the live agreement preview.

## Demo

The Template Playground is deployed at: [https://playground.accordproject.org](https://playground.accordproject.org)

In browsers that support [WebMCP](https://developer.chrome.com/docs/ai/webmcp), your own AI agent can read and edit the open template. See [Using the tools](./DEVELOPERS.md#using-the-tools).

---

<p align="center">
  <a href="https://www.accordproject.org/">
    <img src="public/APLogo.png" alt="Accord Project Logo" width="400" />
  </a>
</p>

<p align="center">
  <a href="./LICENSE">
    <img src="https://img.shields.io/github/license/accordproject/template-playground?color=bright-green" alt="GitHub license">
  </a>
  <a href="https://discord.gg/Zm99SKhhtA">
    <img src="https://img.shields.io/badge/Accord%20Project-Join%20Discord-blue" alt="Join the Accord Project Discord"/>
  </a>
</p>

Accord Project is an open source, non-profit, initiative working to transform contract management and contract automation by digitizing contracts. Accord Project operates under the umbrella of the [Linux Foundation][linuxfound]. The technical charter for the Accord Project can be found [here][charter].

## Learn More About Accord Project

### [Overview][apmain]

### [Documentation][apdoc]

## Contributing

The Accord Project technology is being developed as open source. All the software packages are being actively maintained on GitHub and we encourage organizations and individuals to contribute requirements, documentation, issues, new templates, and code.

Find out what’s coming on our [blog][apblog].

Join the Accord Project Technology Working Group [Discord channel][apdiscord] to get involved!

For code contributions, read our [CONTRIBUTING guide][contributing] and information for [DEVELOPERS][developers].

### README Badge

Using Accord Project? Add a README badge to let everyone know: [![accord project](https://img.shields.io/badge/powered%20by-accord%20project-19C6C8.svg)](https://www.accordproject.org/)

```
[![accord project](https://img.shields.io/badge/powered%20by-accord%20project-19C6C8.svg)](https://www.accordproject.org/)
```

## License <a name="license"></a>

Accord Project source code files are made available under the [Apache License, Version 2.0][apache].
Accord Project documentation files are made available under the [Creative Commons Attribution 4.0 International License][creativecommons] (CC-BY-4.0).

Copyright 2018-2019 Clause, Inc. All trademarks are the property of their respective owners. See [LF Projects Trademark Policy](https://lfprojects.org/policies/trademark-policy/).

[linuxfound]: https://www.linuxfoundation.org
[charter]: https://github.com/accordproject/governance/blob/master/accord-project-technical-charter.md
[apmain]: https://accordproject.org/
[apblog]: https://accordproject.org/news
[apdoc]: https://docs.accordproject.org/
[apdiscord]: https://discord.gg/Zm99SKhhtA
[contributing]: ./CONTRIBUTING.md
[developers]: ./DEVELOPERS.md
[apache]: ./LICENSE
[creativecommons]: http://creativecommons.org/licenses/by/4.0/
