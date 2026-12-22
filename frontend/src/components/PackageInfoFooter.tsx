import type React from "react";
import type { ReactNode } from "react";
import PackageInfo from "./PackageInfo";

/** A details panel with the view's footer line below. */
export const InfoFooter: React.FC<{ footer: string; children?: ReactNode }> = ({ footer, children }) => (
    <div className="info-footer-container">
        {children != null && <div className="package-info">{children}</div>}
        <div className="package-footer">{footer}</div>
    </div>
);

type PackageInfoFooterProps = React.ComponentProps<typeof PackageInfo> & { footer: string };

/** The selected package's details with the view's footer line below. */
const PackageInfoFooter: React.FC<PackageInfoFooterProps> = ({ footer, ...infoProps }) => (
    <InfoFooter footer={footer}>
        <PackageInfo {...infoProps} />
    </InfoFooter>
);

export default PackageInfoFooter;
