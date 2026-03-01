const cds = require('@sap/cds');
const { SELECT, UPDATE } = cds;
const LOG = cds.log('leave-service');

module.exports = cds.service.impl(async function () {

    const { LeaveRequests, EmployeeLeaveBalance } = this.entities;

    // =========================
    // GLOBAL REQUEST LOGGING
    // =========================
    this.before('*', async (req) => {
        LOG.info(`[REQUEST] ${req.method} ${req.path} at ${new Date().toISOString()}`);

        if (req.data && Object.keys(req.data).length > 0) {
            LOG.info(`[PAYLOAD] ${JSON.stringify(req.data)}`);
        }
    });

    // =========================
    // GLOBAL RESPONSE LOGGING
    // =========================
    this.after('*', async (data, req) => {
        LOG.info(`[RESPONSE] ${req.method} ${req.path} completed`);
    });

    // =========================
    // GLOBAL ERROR LOGGING
    // =========================
    this.on('error', (err, req) => {
        LOG.error(`[ERROR] ${req.method} ${req.path} -> ${err.message}`);
    });

    // =========================
    // APPROVE ACTION
    // =========================
    this.on('approve', 'LeaveRequests', async (req) => {

        const requestID = req.params[0].ID;
        LOG.info(`Approve triggered for ${requestID}`);

        const request = await SELECT.one.from(LeaveRequests).where({ ID: requestID });

        if (!request) {
            LOG.error(`Request not found: ${requestID}`);
            return req.error({
                code: 'REQUEST_NOT_FOUND',
                message: 'Leave request not found',
                status: 404
            });
        }

        if (request.status !== 'Pending') {
            LOG.warn(`Attempt to approve non-pending request ${requestID}`);
            return req.error({
                code: 'INVALID_STATUS',
                message: 'Only pending requests can be approved',
                status: 400
            });
        }

        const start = new Date(request.startDate);
        const end = new Date(request.endDate);
        const diffTime = end - start;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

        const rowsAffected = await UPDATE(EmployeeLeaveBalance)
            .set({ remainingDays: { '-=': diffDays } })
            .where({
                employee_ID: request.employee_ID,
                leaveType_ID: request.leaveType_ID,
                remainingDays: { '>=': diffDays }
            });

        if (rowsAffected === 0) {
            LOG.warn(`Insufficient balance for employee ${request.employee_ID}`);
            return req.error({
                code: 'BALANCE_INSUFFICIENT',
                message: 'Insufficient leave balance',
                target: 'remainingDays',
                status: 400
            });
        }

        await UPDATE(LeaveRequests)
            .set({ status: 'Approved' })
            .where({ ID: requestID });

        LOG.info(`Leave approved successfully for ${requestID}`);

        return {
            message: 'Leave request approved successfully'
        };
    });

    // =========================
    // REJECT ACTION
    // =========================
    this.on('reject', 'LeaveRequests', async (req) => {

        const requestID = req.params[0].ID;
        LOG.info(`Reject triggered for ${requestID}`);

        const request = await SELECT.one.from(LeaveRequests).where({ ID: requestID });

        if (!request) {
            LOG.error(`Request not found: ${requestID}`);
            return req.error({
                code: 'REQUEST_NOT_FOUND',
                message: 'Leave request not found',
                status: 404
            });
        }

        if (request.status !== 'Pending') {
            LOG.warn(`Attempt to reject non-pending request ${requestID}`);
            return req.error({
                code: 'INVALID_STATUS',
                message: 'Only pending requests can be rejected',
                status: 400
            });
        }

        await UPDATE(LeaveRequests)
            .set({
                status: 'Rejected',
                managerComment: req.data.comment || null
            })
            .where({ ID: requestID });

        LOG.info(`Leave rejected successfully for ${requestID}`);

        return {
            message: 'Leave request rejected successfully'
        };
    });

});