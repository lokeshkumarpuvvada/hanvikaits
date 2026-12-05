import './globals.css';
import adminPackage from '../package.json';

export const metadata = {
    title: `Hanvika 2FA Admin Page v${adminPackage.version}`,
    description: 'Secure Hanvika IT Solutions content and operations dashboard.',
    robots: {
        index: false,
        follow: false,
    },
};

export default function RootLayout({ children }) {
    return (
        <html lang="en">
            <body>{children}</body>
        </html>
    );
}
