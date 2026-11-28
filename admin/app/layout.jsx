import './globals.css';

export const metadata = {
    title: 'Hanvika Admin',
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
