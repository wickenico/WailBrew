import type React from "react";
import PackageInfo from "./PackageInfo";

type PackageInfoFooterProps = React.ComponentProps<typeof PackageInfo> & { footer: string };

/** The selected package's details with the view's footer line below. */
const PackageInfoFooter: React.FC<PackageInfoFooterProps> = ({ footer, ...infoProps }) => (
    <div className="info-footer-container">
        <div className="package-info">
            <PackageInfo {...infoProps} />
        </div>
        <div className="package-footer">{footer}</div>
    </div>
);

export default PackageInfoFooter;
