# Contributing to Snomio

First off, thanks for taking the time to contribute! ❤️

All types of contributions are encouraged and valued. See the [Table of Contents](#table-of-contents) for different ways to help and details about how this project handles them. Please make sure to read the relevant section before making your contribution. It will make it a lot easier for us maintainers and smooth out the experience for all involved. The community looks forward to your contributions. 🎉

> And if you like the project, but just don't have time to contribute, that's fine. There are other easy ways to support the project and show your appreciation, which we would also be very happy about:
> - Star the project
> - Tweet/X/whatever about it
> - Refer this project in your project's readme
> - Mention the project at local meetups and tell your friends/colleagues

## Table of Contents

- [Contributing to Snomio](#contributing-to-snomio)
  - [Table of Contents](#table-of-contents)
  - [Code of Conduct](#code-of-conduct)
  - [I Have a Question](#i-have-a-question)
  - [Branching Strategy](#branching-strategy)
  - [I Want To Contribute](#i-want-to-contribute)
    - [Reporting Bugs](#reporting-bugs)
      - [Before Submitting a Bug Report](#before-submitting-a-bug-report)
      - [How Do I Submit a Good Bug Report?](#how-do-i-submit-a-good-bug-report)
    - [Suggesting Enhancements](#suggesting-enhancements)
      - [Before Submitting an Enhancement](#before-submitting-an-enhancement)
      - [How Do I Submit a Good Enhancement Suggestion?](#how-do-i-submit-a-good-enhancement-suggestion)
  - [Definition of Done](#definition-of-done)
  - [Styleguides](#styleguides)
    - [Commit Messages](#commit-messages)
  - [Attribution](#attribution)


## Code of Conduct

This project and everyone participating in it is governed by the
[Snomio Code of Conduct](/code_of_conduct.md).
By participating, you are expected to uphold this code. Please report unacceptable behavior
to <ontoserversupport@csiro.au>.


## I Have a Question

> If you want to ask a question, we assume that you have read the available [User Guide](./docs/USERGUIDE.md).

Before you ask a question, it is best to search for existing [Issues](https://github.com/aehrc/Snomio/issues) that might help you. In case you have found a suitable issue and still need clarification, you can write your question in this issue. It is also advisable to search the internet for answers first.

If you then still feel the need to ask a question and need clarification, we recommend the following:

- Open an [Issue](https://github.com/aehrc/Snomio/issues/new).
- Provide as much context as you can about what you're running into.
- Provide project and platform versions (java, npm, etc), depending on what seems relevant.

We will then take care of the issue as soon as possible.

## Branching Strategy
This project uses github flow (which you can read about [here](https://docs.github.com/en/get-started/using-github/github-flow)) if you wish to contribute you should make a branch off of main, make your changes and then open a pr and attempt to have it merged into main. To have your pull request successfully merged to main, you will have to pass all of the criteria in the [Definition of Done](#definition-of-done).

## I Want To Contribute

> ### Legal Notice 
> When contributing to this project, you must agree that you have authored 100% of the content, that you have the necessary rights to the content and that the content you contribute may be provided under the project license.

### Reporting Bugs

#### Before Submitting a Bug Report

A good bug report shouldn't leave others needing to chase you up for more information. Therefore, we ask you to investigate carefully, collect information and describe the issue in detail in your report. Please complete the following steps in advance to help us fix any potential bug as fast as possible.

- Make sure that you are using the latest version.
- Determine if your bug is really a bug and not an error on your side e.g. using incompatible environment components/versions (Make sure that you have read the [documentation](/README.md). If you are looking for support, you might want to check [this section](#i-have-a-question)).
- To see if other users have experienced (and potentially already solved) the same issue you are having, check if there is not already a bug report existing for your bug or error in the [bug tracker](https://github.com/aehrc/Snomio/issues?q=label%3Abug).
- Also make sure to search the internet (including Stack Overflow) to see if users outside of the GitHub community have discussed the issue.
- Collect information about the bug:
  - Stack trace (Traceback)
  - OS, Platform and Version (Windows, Linux, macOS, x86, ARM)
  - Version of the interpreter, compiler, SDK, runtime environment, package manager, depending on what seems relevant.
  - Possibly your input and the output
- Can you reliably reproduce the issue? And can you also reproduce it with older versions?

#### How Do I Submit a Good Bug Report?

> You must never report security related issues, vulnerabilities or bugs including sensitive information to the issue tracker, or elsewhere in public. Instead sensitive bugs must be sent by email to <ontoserversupport@csiro.au>.

We use GitHub issues to track bugs and errors. If you run into an issue with the project:

- Open an [Issue](https://github.com/aehrc/Snomio/issues/new). (Since we can't be sure at this point whether it is a bug or not, we ask you not to talk about a bug yet and not to label the issue.)
- Explain the behavior you would expect and the actual behavior.
- Please provide as much context as possible and describe the *reproduction steps* that someone else can follow to recreate the issue on their own. This usually includes your code. For good bug reports you should isolate the problem and create a reduced test case.
- Provide the information you collected in the previous section.

Once it's filed:

- The project team will label the issue accordingly.
- A team member will try to reproduce the issue with your provided steps. If there are no reproduction steps or no obvious way to reproduce the issue, the team will ask you for those steps and mark the issue as `needs-repro`. Bugs with the `needs-repro` tag will not be addressed until they are reproduced.
- If the team is able to reproduce the issue, it will be marked `bug`, given a Priority (P0-P3) on the [NCTS Tooling project board](https://github.com/orgs/aehrc/projects/46), and left to be [implemented by someone](#branching-strategy). Priority labels (`high`, `medium`, `low`) are no longer used. See [backlog conventions](/.github/backlog-conventions.md) for how issues are triaged and prioritised.

A template exists for a bug report which can be found titled [report.bug.md](/.github/ISSUE_TEMPLATE/report-bug.md).


### Suggesting Enhancements

This section guides you through submitting an enhancement suggestion for Snomio, **including completely new features and minor improvements to existing functionality**. Following these guidelines will help maintainers and the community to understand your suggestion and find related suggestions.

#### Before Submitting an Enhancement

- Make sure that you are using the latest version.
- Read the [documentation](/README.md) carefully and find out if the functionality is already covered, maybe by an individual configuration.
- Perform a [search](https://github.com/aehrc/Snomio/issues) to see if the enhancement has already been suggested. If it has, add a comment to the existing issue instead of opening a new one.
- Find out whether your idea fits with the scope and aims of the project. It's up to you to make a strong case to convince the project's developers of the merits of this feature. Keep in mind that we want features that will be useful to the majority of our users and not just a small subset. If you're just targeting a minority of users, consider writing an add-on/plugin library.

#### How Do I Submit a Good Enhancement Suggestion?

Enhancement suggestions are tracked as [GitHub issues](https://github.com/aehrc/Snomio/issues).

- Use a **clear and descriptive title** for the issue to identify the suggestion.
- Provide a **step-by-step description of the suggested enhancement** in as many details as possible.
- **Describe the current behavior** and **explain which behavior you expected to see instead** and why. At this point you can also tell which alternatives do not work for you.
- You may want to **include screenshots and animated GIFs** which help you demonstrate the steps or point out the part which the suggestion is related to. You can use [this tool](https://www.cockos.com/licecap/) to record GIFs on macOS and Windows, and [this tool](https://github.com/colinkeenan/silentcast) or [this tool](https://github.com/GNOME/byzanz) on Linux.
- **Explain why this enhancement would be useful** to most Snomio users. You may also want to point out the other projects that solved it better and which could serve as inspiration.

A template exists for an enhancement request which can be found titled [user-story.md](/.github/ISSUE_TEMPLATE/user-story.md).

## Definition of Done
When working on a Snomio feature, the following DoD must be checked/reviewed to ensure it is ready to merge back into MAIN:
- Code reviewed by at least one developer that was not the primary contributor to the change (via pull request).
- Any identified refactoring is complete, or has been represented on the backlog.
- Check and verify downstream dependencies have not been broken by the change.
- Automated tests have been updated, and new areas of functionality have adequate coverage.
- Any required database migrations are included
- Any manual database migrations that might be required are included within the pull request as a comment.
- Manual tests have been updated and documented.
- Green build on feature branch, with all automated tests executed and passing or quarantined (with linked open defect).
- e2e tests have been updated if the feature affects the UI, along with all existing tests being green.
- Acceptance criteria demonstrated to Product Owner.
- Documentation has been updated.

## Styleguides

This project uses the google java code style guide, to have a pr accepting you must format your code following this style. 

### Commit Messages

Commit messages must be descriptive, more can be learnt by viewing the [PULL_REQUEST_TEMPLATE](./.github/ISSUE_TEMPLATE/PULL_REQUEST_TEMPLATE.md)

## Attribution
This guide is based on the **contributing-gen**. [Make your own](https://github.com/bttger/contributing-gen)!
