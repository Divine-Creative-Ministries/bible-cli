# Found a security problem?

Please tell us privately first: [hello@divinecreative.org](mailto:hello@divinecreative.org). Say what you found and how to
see it happen. We'll write back, fix it, and say who found it if you'd like.

The ones that matter most are in `apps/gateway`, which keeps people's accounts and their locked studies, and in
`packages/study`, which locks them. Please try things on a server of your own (`npm run dev -w @bible-cli/gateway`) and
never on somebody else's account.
